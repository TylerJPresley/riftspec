import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { getCategories, getVenues } from "../src/catalog.mjs";
import {
  BROAD_PICKER_GROUPS,
  FOOD_CATEGORIES,
  THINGS_TO_DO_CATEGORIES,
  getPickerOptions,
  pickRandomVenue,
} from "../src/planner.mjs";

function makeSeededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeVenue(overrides = {}) {
  return {
    id: "test-venue",
    name: "Test Venue",
    category: "dining",
    rating: 4.6,
    ratingSource: "Google",
    price: "$$",
    area: "Downtown Conway",
    address: "100 Main St, Conway, AR 72032",
    phone: "(501) 555-0100",
    hours: "Daily 11am–9pm",
    website: "https://example.com/test",
    summary: "Synthetic test venue.",
    familyFriendly: true,
    ...overrides,
  };
}

describe("Planner exported constants & getPickerOptions", () => {
  it("exports frozen broad picker groups and category partitions", () => {
    assert.deepEqual(BROAD_PICKER_GROUPS, ["food", "things-to-do", "family", "any"]);
    assert.equal(Object.isFrozen(BROAD_PICKER_GROUPS), true);

    assert.deepEqual(FOOD_CATEGORIES, [
      "dining",
      "coffee-bakeries",
      "breweries-nightlife",
    ]);
    assert.equal(Object.isFrozen(FOOD_CATEGORIES), true);

    assert.deepEqual(THINGS_TO_DO_CATEGORIES, [
      "outdoors-trails",
      "arts-culture",
      "shopping",
      "active-recreation",
    ]);
    assert.equal(Object.isFrozen(THINGS_TO_DO_CATEGORIES), true);
  });

  it("returns structured frozen metadata for all 4 broad groups and 7 CVB categories", () => {
    const options = getPickerOptions();
    assert.equal(Object.isFrozen(options), true);
    assert.equal(Object.isFrozen(options.groups), true);
    assert.equal(Object.isFrozen(options.categories), true);

    assert.equal(options.groups.length, 4);
    assert.deepEqual(
      options.groups.map((g) => [g.id, g.label, g.kind]),
      [
        ["food", "Food & Drink", "group"],
        ["things-to-do", "Stuff to Do", "group"],
        ["family", "Family Fun", "group"],
        ["any", "Surprise Me (All)", "group"],
      ]
    );

    assert.equal(options.categories.length, 7);
    assert.deepEqual(
      options.categories.map((c) => c.id),
      getCategories().map((c) => c.id)
    );
    assert.ok(options.categories.every((c) => c.kind === "category" && c.label.length > 0));
  });
});

describe("pickRandomVenue — broad groups, all 7 CVB categories, and validation", () => {
  it("defaults to selection='any' when omitted and supports both selection and target alias", () => {
    const defPick = pickRandomVenue({ rng: () => 0 });
    assert.equal(defPick.selection, "any");
    assert.ok(defPick.venue);
    assert.equal(defPick.candidateCount, 32);
    assert.equal(defPick.fallbackUsed, false);
    assert.equal(defPick.notice, null);

    const viaTarget = pickRandomVenue({ target: "food", rng: makeSeededRng(42) });
    const viaSelection = pickRandomVenue({ selection: "food", rng: makeSeededRng(42) });
    assert.deepEqual(viaTarget, viaSelection);
    assert.equal(viaTarget.selection, "food");
    assert.equal(viaTarget.candidateCount, 17);
  });

  it("throws RangeError naming unknown selection or target values", () => {
    for (const bad of ["breakfast", "unknown-group", "", null, 42]) {
      assert.throws(
        () => pickRandomVenue({ selection: bad }),
        (err) => err instanceof RangeError && err.message.includes(String(bad))
      );
      assert.throws(
        () => pickRandomVenue({ target: bad }),
        (err) => err instanceof RangeError && err.message.includes(String(bad))
      );
    }
  });

  it("picks valid venues across all 4 broad groups with exact pool counts", () => {
    const foodSet = new Set(FOOD_CATEGORIES);
    const thingsSet = new Set(THINGS_TO_DO_CATEGORIES);

    for (let seed = 1; seed <= 25; seed += 1) {
      const food = pickRandomVenue({ selection: "food", rng: makeSeededRng(seed) });
      assert.equal(food.selection, "food");
      assert.ok(food.venue);
      assert.equal(foodSet.has(food.venue.category), true);
      assert.equal(food.candidateCount, 17);
      assert.equal(food.fallbackUsed, false);
      assert.equal(food.notice, null);

      const things = pickRandomVenue({
        selection: "things-to-do",
        rng: makeSeededRng(seed + 100),
      });
      assert.equal(things.selection, "things-to-do");
      assert.ok(things.venue);
      assert.equal(thingsSet.has(things.venue.category), true);
      assert.equal(things.candidateCount, 15);
      assert.equal(things.fallbackUsed, false);
      assert.equal(things.notice, null);

      const family = pickRandomVenue({
        selection: "family",
        rng: makeSeededRng(seed + 200),
      });
      assert.equal(family.selection, "family");
      assert.ok(family.venue);
      assert.equal(family.venue.familyFriendly, true);
      assert.equal(family.candidateCount, 28);
      assert.equal(family.fallbackUsed, false);
      assert.equal(family.notice, null);

      const any = pickRandomVenue({ selection: "any", rng: makeSeededRng(seed + 300) });
      assert.equal(any.selection, "any");
      assert.ok(any.venue);
      assert.equal(any.candidateCount, 32);
      assert.equal(any.fallbackUsed, false);
      assert.equal(any.notice, null);
    }
  });

  it("picks valid venues across all 7 individual CVB categories deterministically", () => {
    const expectedCounts = {
      "coffee-bakeries": 5,
      dining: 8,
      "breweries-nightlife": 4,
      "outdoors-trails": 4,
      "arts-culture": 3,
      shopping: 3,
      "active-recreation": 5,
    };

    for (const [catId, expectedCount] of Object.entries(expectedCounts)) {
      for (let seed = 1; seed <= 10; seed += 1) {
        const res = pickRandomVenue({ selection: catId, rng: makeSeededRng(seed * 31) });
        assert.equal(res.selection, catId);
        assert.ok(res.venue);
        assert.equal(res.venue.category, catId);
        assert.equal(res.candidateCount, expectedCount);
        assert.equal(res.fallbackUsed, false);
        assert.equal(res.notice, null);
      }
    }

    const first = pickRandomVenue({ selection: "coffee-bakeries", rng: makeSeededRng(20261218) });
    const second = pickRandomVenue({ selection: "coffee-bakeries", rng: makeSeededRng(20261218) });
    assert.deepEqual(first, second);
    assert.equal(JSON.stringify(first), JSON.stringify(second));
  });
});

describe("pickRandomVenue — price filter, skipVisited fallback, anti-repeat, and safe RNG", () => {
  it("applies optional price filter and returns exact empty-match structure when 0 venues match", () => {
    for (let seed = 1; seed <= 15; seed += 1) {
      const freeThings = pickRandomVenue({
        selection: "things-to-do",
        price: "Free",
        rng: makeSeededRng(seed),
      });
      assert.ok(freeThings.venue);
      assert.equal(freeThings.venue.price, "Free");
      assert.equal(freeThings.candidateCount, 6);
    }

    const emptyArts = pickRandomVenue({ selection: "arts-culture", price: "$$$" });
    assert.deepEqual(emptyArts, {
      selection: "arts-culture",
      venue: null,
      candidateCount: 0,
      fallbackUsed: false,
      notice: "No venues match that category and price filter.",
    });

    const emptyFoodFree = pickRandomVenue({ selection: "food", price: "Free" });
    assert.deepEqual(emptyFoodFree, {
      selection: "food",
      venue: null,
      candidateCount: 0,
      fallbackUsed: false,
      notice: "No venues match that category and price filter.",
    });

    const emptyCustom = pickRandomVenue({ venues: [], selection: "family" });
    assert.deepEqual(emptyCustom, {
      selection: "family",
      venue: null,
      candidateCount: 0,
      fallbackUsed: false,
      notice: "No venues match that category and price filter.",
    });

    // "all", "", or null behaves as unfiltered
    for (const unfilteredPrice of ["all", "", null, undefined]) {
      const pick = pickRandomVenue({
        selection: "food",
        price: unfilteredPrice,
        rng: () => 0,
      });
      assert.equal(pick.candidateCount, 17);
      assert.ok(pick.venue);
    }
  });

  it("enforces anti-repeat against lastVenueId (and excludeId) when candidateCount >= 2, and handles sole candidate", () => {
    const twoVenues = [
      makeVenue({ id: "spot-a", category: "dining", price: "$$" }),
      makeVenue({ id: "spot-b", category: "dining", price: "$$" }),
    ];

    for (const constant of [0, 0.25, 0.5, 0.75, 0.999999]) {
      const viaLast = pickRandomVenue({
        venues: twoVenues,
        selection: "dining",
        lastVenueId: "spot-a",
        rng: () => constant,
      });
      assert.equal(viaLast.venue.id, "spot-b");
      assert.equal(viaLast.candidateCount, 2);

      const viaExclude = pickRandomVenue({
        venues: twoVenues,
        selection: "dining",
        excludeId: "spot-b",
        rng: () => constant,
      });
      assert.equal(viaExclude.venue.id, "spot-a");
      assert.equal(viaExclude.candidateCount, 2);
    }

    // Single-candidate exception on real dataset: Mike's Place is the sole $$$ dining venue
    const sole = pickRandomVenue({
      selection: "dining",
      price: "$$$",
      lastVenueId: "mikes-place",
      rng: () => 0,
    });
    assert.equal(sole.venue.id, "mikes-place");
    assert.equal(sole.candidateCount, 1);
    assert.equal(sole.fallbackUsed, false);
    assert.equal(sole.notice, null);
  });

  it("skips visited venues and falls back gracefully with notice when all matching venues are visited", () => {
    const freeThings = getVenues().filter(
      (v) => THINGS_TO_DO_CATEGORIES.includes(v.category) && v.price === "Free"
    );
    assert.equal(freeThings.length, 6);

    // Visit 5 of 6 -> picks sole remaining unvisited venue without fallback
    const visitedFive = freeThings.slice(0, 5).map((v) => v.id);
    const remainingId = freeThings[5].id;
    const unvisitedPick = pickRandomVenue({
      selection: "things-to-do",
      price: "Free",
      skipVisited: true,
      visitedIds: visitedFive,
      rng: () => 0.9,
    });
    assert.equal(unvisitedPick.venue.id, remainingId);
    assert.equal(unvisitedPick.candidateCount, 1);
    assert.equal(unvisitedPick.fallbackUsed, false);
    assert.equal(unvisitedPick.notice, null);

    // Visit all 6 -> falls back to full matching pool with notice and still avoids lastVenueId
    const visitedAll = new Set(freeThings.map((v) => v.id));
    const fallbackPick = pickRandomVenue({
      selection: "things-to-do",
      price: "Free",
      skipVisited: true,
      visitedIds: visitedAll,
      lastVenueId: freeThings[0].id,
      rng: () => 0,
    });
    assert.ok(fallbackPick.venue);
    assert.equal(fallbackPick.venue.price, "Free");
    assert.notEqual(fallbackPick.venue.id, freeThings[0].id);
    assert.equal(fallbackPick.candidateCount, 6);
    assert.equal(fallbackPick.fallbackUsed, true);
    assert.equal(typeof fallbackPick.notice, "string");
    assert.ok(fallbackPick.notice.length > 0);

    // When skipVisited is false, visitedIds does not trigger fallback
    const noSkip = pickRandomVenue({
      selection: "things-to-do",
      price: "Free",
      skipVisited: false,
      visitedIds: visitedAll,
      rng: () => 0,
    });
    assert.equal(noSkip.fallbackUsed, false);
    assert.equal(noSkip.notice, null);
  });

  it("clamps negative, >=1, non-finite, and non-numeric rng values safely", () => {
    const wildOutputs = [
      -100,
      -0.001,
      0,
      1,
      1.0001,
      99999,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      null,
      undefined,
      "not-a-number",
    ];

    for (const val of wildOutputs) {
      const pick = pickRandomVenue({
        selection: "food",
        rng: () => val,
      });
      assert.ok(pick.venue);
      assert.equal(FOOD_CATEGORIES.includes(pick.venue.category), true);
    }
  });
});
