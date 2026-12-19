import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  RATING_CEILING,
  RATING_FLOOR,
  VALID_IMAGE_KINDS,
  VALID_PRICES,
  filterVenues,
  getCatalogMeta,
  getCategories,
  getPickerGroups,
  getValidVenueIds,
  getVenueById,
  getVenues,
  loadCatalog,
  setCatalogData,
  validateCatalog,
} from "../src/catalog.mjs";

const EXPECTED_CATEGORY_COUNTS = {
  "coffee-bakeries": 5,
  dining: 8,
  "breweries-nightlife": 4,
  "outdoors-trails": 4,
  "arts-culture": 3,
  shopping: 3,
  "active-recreation": 5,
};

function makeValidVenue(overrides = {}) {
  return {
    id: "sample-venue",
    name: "Sample Venue",
    category: "dining",
    rating: 4.5,
    ratingSource: "Google",
    price: "$$",
    area: "Downtown Conway",
    address: "100 Front St, Conway, AR 72032",
    phone: "(501) 555-0199",
    hours: "Mon–Sat 11am–9pm · Closed Sun",
    website: "https://example.com/sample",
    menuUrl: "https://example.com/sample/menu",
    summary: "A verified Conway sample venue for testing.",
    familyFriendly: true,
    image: {
      src: "./assets/images/cat-dining.webp",
      alt: "Editorial illustration of local Southern dining and downtown Conway restaurant fare",
      kind: "illustration",
      credit: "",
      creditUrl: "",
    },
    ...overrides,
  };
}

describe("Catalog v0.2.0 dataset & metadata", () => {
  it("exposes verified catalog metadata with lastVerified and updated contact disclaimer", () => {
    const meta = getCatalogMeta();
    assert.equal(meta.city, "Conway, AR");
    assert.equal(meta.lastVerified, "2026-12-18");
    assert.equal(meta.ratingFloor, 4.0);
    assert.equal(meta.venueCount, 32);
    assert.equal(
      meta.disclaimer,
      "Hours, seasonal schedules, contact info, and star ratings can change—confirm directly with venues before heading out."
    );
    assert.equal(RATING_FLOOR, 4.0);
    assert.equal(RATING_CEILING, 5.0);
    assert.deepEqual(VALID_PRICES, ["Free", "$", "$$", "$$$"]);
    assert.deepEqual(VALID_IMAGE_KINDS, ["photo", "illustration"]);
  });

  it("exposes all 7 CVB categories and 4 broad pickerGroups in canonical order", () => {
    const categories = getCategories();
    assert.equal(categories.length, 7);
    assert.deepEqual(
      categories.map((c) => c.id),
      [
        "coffee-bakeries",
        "dining",
        "breweries-nightlife",
        "outdoors-trails",
        "arts-culture",
        "shopping",
        "active-recreation",
      ]
    );
    for (const c of categories) {
      assert.equal(typeof c.label, "string");
      assert.ok(c.label.trim().length > 0);
    }

    const pickerGroups = getPickerGroups();
    assert.equal(pickerGroups.length, 4);
    assert.deepEqual(
      pickerGroups.map((g) => [g.id, g.label]),
      [
        ["food", "Food & Drink"],
        ["things-to-do", "Stuff to Do"],
        ["family", "Family Fun"],
        ["any", "Surprise Me (All)"],
      ]
    );
    assert.deepEqual(pickerGroups[0].categories, [
      "dining",
      "coffee-bakeries",
      "breweries-nightlife",
    ]);
    assert.deepEqual(pickerGroups[1].categories, [
      "outdoors-trails",
      "arts-culture",
      "shopping",
      "active-recreation",
    ]);
    for (const g of pickerGroups) {
      assert.equal(typeof g.description, "string");
      assert.ok(g.description.trim().length > 10);
      assert.ok(Array.isArray(g.categories));
    }
  });

  it("holds exactly 32 verified >=4.0 open Conway venues with clean v0.2.0 schema", () => {
    const venues = getVenues();
    assert.equal(venues.length, 32);

    const validation = validateCatalog(venues);
    assert.equal(validation.valid, true, validation.errors.join("; "));
    assert.deepEqual(validation.errors, []);

    const counts = {};
    const banned = [
      "wunderhaus",
      "purple cow",
      "spec ops",
      "board & brush",
      "urban air",
      "conway family bowl",
    ];

    const foodCategories = new Set(["coffee-bakeries", "dining", "breweries-nightlife"]);
    let menuUrlCount = 0;

    for (const venue of venues) {
      counts[venue.category] = (counts[venue.category] || 0) + 1;
      assert.ok(venue.rating >= 4.0 && venue.rating <= 5.0, `bad rating on ${venue.id}`);
      assert.equal(typeof venue.phone, "string", `missing phone on ${venue.id}`);
      assert.ok(venue.hours.trim().length > 0, `blank hours on ${venue.id}`);
      assert.equal(typeof venue.website, "string", `missing website on ${venue.id}`);
      if (venue.website.length > 0) {
        assert.ok(venue.website.startsWith("https://"), `non-https website on ${venue.id}`);
      }
      assert.equal(typeof venue.menuUrl, "string", `missing menuUrl on ${venue.id}`);
      if (foodCategories.has(venue.category)) {
        assert.ok(venue.menuUrl.startsWith("https://"), `missing https menuUrl on food venue ${venue.id}`);
        menuUrlCount += 1;
      } else {
        assert.equal(venue.menuUrl, "", `non-food venue ${venue.id} should have empty menuUrl`);
      }

      // Legacy v0.1.0 fields removed cleanly
      assert.equal(Object.hasOwn(venue, "slots"), false, `legacy slots on ${venue.id}`);
      assert.equal(Object.hasOwn(venue, "presets"), false, `legacy presets on ${venue.id}`);
      assert.equal(Object.hasOwn(venue, "hoursNote"), false, `legacy hoursNote on ${venue.id}`);
      assert.equal(Object.hasOwn(venue, "sourceUrl"), false, `legacy sourceUrl on ${venue.id}`);

      const low = `${venue.id} ${venue.name}`.toLowerCase();
      for (const excluded of banned) {
        assert.ok(!low.includes(excluded), `excluded venue found: ${venue.id}`);
      }
    }

    assert.equal(menuUrlCount, 17);
    assert.deepEqual(counts, EXPECTED_CATEGORY_COUNTS);
  });

  it("includes verified contact info, tightened addresses, hours, and Mayflower distance disclosure", () => {
    const cadron = getVenueById("cadron-settlement-park");
    assert.equal(cadron.address, "6200 Hwy 319, Conway, AR 72034");
    assert.equal(cadron.phone, "(501) 450-6186");

    const laurel = getVenueById("laurel-park");
    assert.equal(laurel.address, "2310 Robinson Ave, Conway, AR 72034");

    const reynolds = getVenueById("reynolds-performance-hall");
    assert.equal(reynolds.address, "223 Beatrice Powell Dr, Conway, AR 72035");

    const museum = getVenueById("faulkner-county-museum");
    assert.equal(museum.address, "801 Locust Ave, Conway, AR 72034");

    const jenifers = getVenueById("jenifers-antiques");
    assert.equal(jenifers.website, "");
    assert.equal(jenifers.phone, "(501) 764-1311");

    const pasta = getVenueById("pasta-grill");
    assert.match(pasta.hours, /Closed Sun/i);

    const rogue = getVenueById("the-rogue-roundabout");
    assert.match(rogue.hours, /Closed Mon/i);

    const hollys = getVenueById("hollys-country-cooking");
    assert.match(hollys.hours, /Mon–Fri 11am–2pm/i);
    assert.equal(hollys.website, "https://www.hollyscountrycookin.com/");
    assert.equal(hollys.menuUrl, "https://www.hollyscountrycookin.com/menu/");

    const kings = getVenueById("kings-live-music");
    assert.match(kings.hours, /Wed–Sat 4pm–2am/i);

    const fiocchi = getVenueById("fiocchi-shooting-sports-complex");
    assert.equal(fiocchi.area, "Lake Conway / Mayflower (~12 mi SE of Downtown Conway)");
    assert.match(fiocchi.hours, /Wed–Sun 8:30am–4:30pm/i);
    assert.match(fiocchi.summary, /bring own gear\/ammo/i);
  });

  it("deep-freezes canonical records and returns isolated ID sets", () => {
    const venues = getVenues();
    assert.equal(Object.isFrozen(venues), true);
    assert.equal(Object.isFrozen(venues[0]), true);
    assert.equal(Object.isFrozen(venues[0].image), true);
    assert.equal(Object.isFrozen(getCatalogMeta()), true);
    assert.equal(Object.isFrozen(getCategories()), true);
    assert.equal(Object.isFrozen(getPickerGroups()), true);
    assert.equal(Object.isFrozen(getPickerGroups()[0].categories), true);

    assert.throws(() => {
      venues[0].rating = 1.0;
    }, TypeError);

    const venueIds = getValidVenueIds();
    assert.ok(venueIds instanceof Set);
    assert.equal(venueIds.size, 32);
    assert.equal(venueIds.has("round-mountain-coffee"), true);
    venueIds.add("injected-id");
    assert.equal(getValidVenueIds().has("injected-id"), false);

    assert.equal(getVenueById("round-mountain-coffee")?.name, "Round Mountain Coffee");
    assert.equal(getVenueById("nonexistent-venue"), null);
    assert.equal(getVenueById(null), null);
  });

  it("preserves hybrid local WebP image metadata on all 32 venues (6 photos, 26 illustrations)", () => {
    const venues = getVenues();
    const photos = venues.filter((v) => v.image.kind === "photo");
    const illustrations = venues.filter((v) => v.image.kind === "illustration");

    assert.equal(photos.length, 6);
    assert.equal(illustrations.length, 26);

    for (const v of photos) {
      assert.equal(v.image.src, `./assets/images/venue-${v.id}.webp`);
      assert.ok(v.image.alt.trim().length > 10);
      assert.ok(v.image.credit.trim().length > 0);
      assert.ok(v.image.creditUrl.startsWith("https://commons.wikimedia.org/"));
    }

    for (const v of illustrations) {
      assert.equal(v.image.src, `./assets/images/cat-${v.category}.webp`);
      assert.ok(v.image.alt.trim().length > 10);
      assert.equal(v.image.credit, "");
      assert.equal(v.image.creditUrl, "");
    }
  });
});

describe("validateCatalog schema, contact fields & >=4.0 floor enforcement", () => {
  it("rejects non-array inputs", () => {
    const res = validateCatalog(null);
    assert.equal(res.valid, false);
    assert.ok(res.errors.length > 0);
  });

  it("rejects ratings below 4.0, above 5.0, or non-finite", () => {
    for (const badRating of [3.99, 0, -1, 5.1, Number.NaN, Number.POSITIVE_INFINITY, "4.5"]) {
      const res = validateCatalog([makeValidVenue({ rating: badRating })]);
      assert.equal(res.valid, false, `expected failure for rating=${String(badRating)}`);
    }
    assert.equal(validateCatalog([makeValidVenue({ rating: 4.0 })]).valid, true);
    assert.equal(validateCatalog([makeValidVenue({ rating: 5.0 })]).valid, true);
  });

  it("rejects duplicate IDs, non-kebab IDs, and missing required strings including hours", () => {
    const dup = validateCatalog([makeValidVenue({ id: "dup-id" }), makeValidVenue({ id: "dup-id" })]);
    assert.equal(dup.valid, false);
    assert.ok(dup.errors.some((e) => /duplicate/i.test(e)));

    const badId = validateCatalog([makeValidVenue({ id: "Not Kebab" })]);
    assert.equal(badId.valid, false);

    for (const field of ["id", "name", "ratingSource", "area", "address", "hours", "summary"]) {
      const res = validateCatalog([makeValidVenue({ [field]: "   " })]);
      assert.equal(res.valid, false, `expected failure for blank ${field}`);
    }
  });

  it("validates phone (empty or >=7 digits in safe chars) and website (empty or https://)", () => {
    assert.equal(validateCatalog([makeValidVenue({ phone: "" })]).valid, true);
    assert.equal(validateCatalog([makeValidVenue({ phone: "+1 (501) 327-2227" })]).valid, true);
    assert.equal(validateCatalog([makeValidVenue({ phone: "501.327.2227" })]).valid, true);

    for (const badPhone of [null, 5013272227, "   ", "123-456", "501-CALL-NOW", "(501) 327-2227;ext=1"]) {
      assert.equal(
        validateCatalog([makeValidVenue({ phone: badPhone })]).valid,
        false,
        `expected failure for phone=${String(badPhone)}`
      );
    }

    assert.equal(validateCatalog([makeValidVenue({ website: "" })]).valid, true);
    assert.equal(validateCatalog([makeValidVenue({ website: "https://example.com" })]).valid, true);
    assert.equal(validateCatalog([makeValidVenue({ menuUrl: "" })]).valid, true);
    assert.equal(validateCatalog([makeValidVenue({ menuUrl: "https://example.com/menu" })]).valid, true);

    for (const badUrl of [
      null,
      "http://example.com",
      "javascript:alert(1)",
      "ftp://example.com",
      "https://",
      "   ",
    ]) {
      assert.equal(
        validateCatalog([makeValidVenue({ website: badUrl })]).valid,
        false,
        `expected failure for website=${String(badUrl)}`
      );
      assert.equal(
        validateCatalog([makeValidVenue({ menuUrl: badUrl })]).valid,
        false,
        `expected failure for menuUrl=${String(badUrl)}`
      );
    }

    assert.equal(validateCatalog([makeValidVenue({ category: "unknown-cat" })]).valid, false);
    assert.equal(validateCatalog([makeValidVenue({ price: "$$$$" })]).valid, false);
    assert.equal(validateCatalog([makeValidVenue({ familyFriendly: "yes" })]).valid, false);
  });

  it("validates venue.image relative ./assets/images/*.webp src, alt, kind, and creditUrl", () => {
    assert.equal(validateCatalog([makeValidVenue({ image: null })]).valid, false);
    assert.equal(validateCatalog([makeValidVenue({ image: undefined })]).valid, false);

    for (const badSrc of [
      "https://example.com/photo.webp",
      "/assets/images/cat-dining.webp",
      "./assets/images/../secret.webp",
      "./assets/images/cat-dining.jpg",
      "./assets/images/CAT_DINING.webp",
      "",
    ]) {
      assert.equal(
        validateCatalog([
          makeValidVenue({
            image: {
              src: badSrc,
              alt: "Valid alt text",
              kind: "illustration",
              credit: "",
              creditUrl: "",
            },
          }),
        ]).valid,
        false,
        `expected failure for image.src=${badSrc}`
      );
    }

    assert.equal(
      validateCatalog([
        makeValidVenue({
          image: {
            src: "./assets/images/cat-dining.webp",
            alt: "   ",
            kind: "illustration",
            credit: "",
            creditUrl: "",
          },
        }),
      ]).valid,
      false
    );

    assert.equal(
      validateCatalog([
        makeValidVenue({
          image: {
            src: "./assets/images/cat-dining.webp",
            alt: "Valid alt text",
            kind: "stock",
            credit: "",
            creditUrl: "",
          },
        }),
      ]).valid,
      false
    );

    for (const badCreditUrl of [
      "http://commons.wikimedia.org/wiki/File:Test.jpg",
      "javascript:alert(1)",
      "https://",
    ]) {
      assert.equal(
        validateCatalog([
          makeValidVenue({
            image: {
              src: "./assets/images/venue-stobys-restaurant.webp",
              alt: "Valid photo alt",
              kind: "photo",
              credit: "Author · CC BY-SA 4.0",
              creditUrl: badCreditUrl,
            },
          }),
        ]).valid,
        false,
        `expected failure for image.creditUrl=${badCreditUrl}`
      );
    }

    assert.equal(
      validateCatalog([
        makeValidVenue({
          image: {
            src: "./assets/images/venue-stobys-restaurant.webp",
            alt: "Valid photo alt",
            kind: "photo",
            credit: "Brandonrush · CC BY-SA 4.0",
            creditUrl: "https://commons.wikimedia.org/wiki/File:Stoby%27s,_Conway,_AR.jpg",
          },
        }),
      ]).valid,
      true
    );
  });
});

describe("filterVenues multi-criteria filtering, broad groups, floor clamp & deterministic sorting", () => {
  it("returns a fresh deterministically sorted array (rating desc, name asc) for empty queries", () => {
    const all = filterVenues();
    assert.equal(all.length, 32);
    assert.notEqual(all, getVenues());
    assert.equal(all[0].id, "climb-conway");

    for (let i = 1; i < all.length; i += 1) {
      const prev = all[i - 1];
      const curr = all[i];
      if (prev.rating === curr.rating) {
        assert.ok(
          prev.name.localeCompare(curr.name, "en", { sensitivity: "base" }) <= 0,
          `alphabetical tie-break failed between ${prev.name} and ${curr.name}`
        );
      } else {
        assert.ok(prev.rating > curr.rating, `rating sort failed between ${prev.name} and ${curr.name}`);
      }
    }

    const second = filterVenues({ search: "   " });
    assert.deepEqual(
      all.map((v) => v.id),
      second.map((v) => v.id)
    );
  });

  it("matches trimmed case-insensitive search across name, summary, area, address, hours, and phone", () => {
    // name
    const pasta = filterVenues({ search: "  PASTA grill " });
    assert.deepEqual(pasta.map((v) => v.id), ["pasta-grill"]);

    // summary
    const cheeseDip = filterVenues({ search: "cheese dip" });
    assert.deepEqual(cheeseDip.map((v) => v.id), ["stobys-restaurant"]);

    // area
    const mayflower = filterVenues({ search: "MAYFLOWER" });
    assert.deepEqual(mayflower.map((v) => v.id), ["fiocchi-shooting-sports-complex"]);

    // address
    const frontSt = filterVenues({ search: "808 Front St" });
    assert.deepEqual(frontSt.map((v) => v.id), ["mikes-place"]);

    // hours
    const closedSun = filterVenues({ search: "closed sun" });
    const ids = closedSun.map((v) => v.id);
    assert.ok(ids.includes("pasta-grill"));
    assert.ok(ids.includes("leflers-fashion"));
    assert.ok(ids.includes("stobys-restaurant"));

    // phone
    const byPhone = filterVenues({ search: "327-2227" });
    assert.deepEqual(byPhone.map((v) => v.id), ["round-mountain-coffee"]);
  });

  it("supports broad picker groups (food, things-to-do, family, all/any) and all 7 CVB categories", () => {
    const food = filterVenues({ category: "food" });
    assert.equal(food.length, 17);
    assert.ok(
      food.every((v) => ["dining", "coffee-bakeries", "breweries-nightlife"].includes(v.category))
    );

    const thingsToDo = filterVenues({ category: "things-to-do" });
    assert.equal(thingsToDo.length, 15);
    assert.ok(
      thingsToDo.every((v) =>
        ["outdoors-trails", "arts-culture", "shopping", "active-recreation"].includes(v.category)
      )
    );

    const family = filterVenues({ category: "family" });
    assert.equal(family.length, 28);
    assert.ok(family.every((v) => v.familyFriendly === true));

    assert.equal(filterVenues({ category: "all" }).length, 32);
    assert.equal(filterVenues({ category: "any" }).length, 32);

    for (const [categoryId, expectedCount] of Object.entries(EXPECTED_CATEGORY_COUNTS)) {
      const results = filterVenues({ category: categoryId });
      assert.equal(results.length, expectedCount, `wrong count for category=${categoryId}`);
      assert.ok(results.every((v) => v.category === categoryId));
    }

    assert.equal(filterVenues({ category: "nonexistent-category" }).length, 0);
  });

  it("clamps minRating below 4.0 or non-finite up to 4.0", () => {
    const custom = [
      makeValidVenue({ id: "sub-floor", name: "Sub Floor", rating: 3.8 }),
      makeValidVenue({ id: "at-floor", name: "At Floor", rating: 4.0 }),
      makeValidVenue({ id: "high-rated", name: "High Rated", rating: 4.9 }),
    ];

    for (const minRating of [2.5, 0, -4, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      const result = filterVenues({ minRating }, custom);
      assert.deepEqual(
        result.map((v) => v.id),
        ["high-rated", "at-floor"],
        `floor clamp failed for minRating=${String(minRating)}`
      );
    }

    const highOnly = filterVenues({ minRating: 4.8 });
    assert.ok(highOnly.length > 0);
    assert.ok(highOnly.every((v) => v.rating >= 4.8));
  });

  it("evaluates category, price, minRating, familyOnly, and hideVisited as logical AND", () => {
    const visited = new Set(["round-mountain-coffee", "blue-sail-coffee"]);
    const filtered = filterVenues({
      category: "coffee-bakeries",
      price: "$",
      minRating: 4.5,
      familyOnly: true,
      hideVisited: true,
      visitedIds: visited,
    });

    assert.deepEqual(
      filtered.map((v) => v.id),
      ["docs-coffee-creamery", "kassis-cookies", "las-delicias"]
    );

    const familyOnly = filterVenues({ familyOnly: true });
    assert.equal(familyOnly.some((v) => !v.familyFriendly), false);
    assert.equal(familyOnly.some((v) => v.id === "mikes-place"), false);
    assert.equal(familyOnly.some((v) => v.id === "shoothouse-usa"), false);

    // Array visitedIds also supported
    const noDocs = filterVenues({
      category: "coffee-bakeries",
      hideVisited: true,
      visitedIds: ["docs-coffee-creamery"],
    });
    assert.equal(noDocs.some((v) => v.id === "docs-coffee-creamery"), false);
    assert.equal(noDocs.length, 4);
  });
});

describe("loadCatalog & setCatalogData boundaries", () => {
  it("loads and validates catalog via injected fetchImpl", async () => {
    const raw = JSON.parse(
      readFileSync(new URL("../data/venues.json", import.meta.url), "utf8")
    );
    let requestedUrl = null;
    const loaded = await loadCatalog(async (url) => {
      requestedUrl = String(url);
      return {
        ok: true,
        status: 200,
        async json() {
          return raw;
        },
      };
    });

    assert.ok(requestedUrl.endsWith("/data/venues.json"));
    assert.equal(loaded.venues.length, 32);
    assert.equal(loaded.pickerGroups.length, 4);
    assert.equal(getVenues().length, 32);
  });

  it("rejects failed HTTP responses or invalid payloads without corrupting active catalog", async () => {
    await assert.rejects(
      () =>
        loadCatalog(async () => ({
          ok: false,
          status: 503,
          async json() {
            return {};
          },
        })),
      /503/
    );

    assert.throws(() => {
      setCatalogData({
        meta: getCatalogMeta(),
        categories: getCategories(),
        pickerGroups: getPickerGroups(),
        venues: [makeValidVenue({ rating: 3.2 })],
      });
    }, /Invalid catalog/i);

    assert.throws(() => {
      setCatalogData({
        meta: getCatalogMeta(),
        categories: getCategories(),
        pickerGroups: [],
        venues: getVenues(),
      });
    }, /pickerGroups/i);

    // Active catalog remains intact
    assert.equal(getVenues().length, 32);
  });
});
