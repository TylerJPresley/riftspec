export const RATING_FLOOR = 4.0;
export const RATING_CEILING = 5.0;

export const VALID_PRICES = Object.freeze(["Free", "$", "$$", "$$$"]);

export const VALID_IMAGE_KINDS = Object.freeze(["photo", "illustration"]);

const DEFAULT_CATEGORY_IDS = new Set([
  "coffee-bakeries",
  "dining",
  "breweries-nightlife",
  "outdoors-trails",
  "arts-culture",
  "shopping",
  "active-recreation",
]);

const DEFAULT_BROAD_GROUP_CATEGORIES = Object.freeze({
  food: new Set(["dining", "coffee-bakeries", "breweries-nightlife"]),
  "things-to-do": new Set([
    "outdoors-trails",
    "arts-culture",
    "shopping",
    "active-recreation",
  ]),
});

const VALID_PRICE_SET = new Set(VALID_PRICES);
const VALID_IMAGE_KIND_SET = new Set(VALID_IMAGE_KINDS);
const KEBAB_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCAL_IMAGE_SRC_RE = /^\.\/assets\/images\/[a-z0-9][a-z0-9-]*\.webp$/;
const PHONE_CHARS_RE = /^[0-9+().\-\s]+$/;
const REQUIRED_STRING_FIELDS = [
  "id",
  "name",
  "ratingSource",
  "area",
  "address",
  "hours",
  "summary",
];

const DATA_URL = new URL("../data/venues.json", import.meta.url);

let catalogState = {
  loaded: false,
  meta: Object.freeze({
    city: "Conway, AR",
    lastVerified: "",
    ratingFloor: RATING_FLOOR,
    venueCount: 0,
    disclaimer: "",
  }),
  categories: Object.freeze([]),
  pickerGroups: Object.freeze([]),
  pickerGroupMap: new Map(),
  venues: Object.freeze([]),
  venueById: new Map(),
  validVenueIds: [],
};

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonBlankString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isSafeHttpsUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function isValidPhone(value) {
  if (typeof value !== "string") {
    return false;
  }
  if (value.length === 0) {
    return true;
  }
  if (!PHONE_CHARS_RE.test(value)) {
    return false;
  }
  const digits = value.match(/[0-9]/g);
  return digits !== null && digits.length >= 7;
}

function deepCloneAndFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => deepCloneAndFreeze(item)));
  }
  if (isPlainObject(value)) {
    const copy = {};
    for (const [key, val] of Object.entries(value)) {
      copy[key] = deepCloneAndFreeze(val);
    }
    return Object.freeze(copy);
  }
  return value;
}

/**
 * Validate an array of venue records against the v0.2.0 Catalog schema and hard >=4.0 floor.
 * @param {unknown} venues
 * @param {{ validCategories?: Set<string> | string[] }} [options]
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateCatalog(venues, options = {}) {
  const errors = [];
  if (!Array.isArray(venues)) {
    return { valid: false, errors: ["Catalog venues must be an array."] };
  }

  const validCategories =
    options.validCategories instanceof Set
      ? options.validCategories
      : Array.isArray(options.validCategories)
        ? new Set(options.validCategories)
        : DEFAULT_CATEGORY_IDS;

  const seenIds = new Set();

  for (let i = 0; i < venues.length; i += 1) {
    const venue = venues[i];
    const label = isPlainObject(venue) && isNonBlankString(venue.id) ? venue.id : `index ${i}`;

    if (!isPlainObject(venue)) {
      errors.push(`Venue at index ${i} must be an object.`);
      continue;
    }

    for (const field of REQUIRED_STRING_FIELDS) {
      if (!isNonBlankString(venue[field])) {
        errors.push(`Venue "${label}" is missing required non-blank string "${field}".`);
      }
    }

    if (isNonBlankString(venue.id)) {
      if (!KEBAB_ID_RE.test(venue.id)) {
        errors.push(`Venue "${venue.id}" id must be lowercase kebab-case.`);
      }
      if (seenIds.has(venue.id)) {
        errors.push(`Duplicate venue id "${venue.id}".`);
      } else {
        seenIds.add(venue.id);
      }
    }

    if (typeof venue.category !== "string" || !validCategories.has(venue.category)) {
      errors.push(`Venue "${label}" has unknown category "${String(venue.category)}".`);
    }

    if (
      typeof venue.rating !== "number" ||
      !Number.isFinite(venue.rating) ||
      venue.rating < RATING_FLOOR ||
      venue.rating > RATING_CEILING
    ) {
      errors.push(
        `Venue "${label}" rating must be a finite number between ${RATING_FLOOR} and ${RATING_CEILING}.`
      );
    }

    if (typeof venue.price !== "string" || !VALID_PRICE_SET.has(venue.price)) {
      errors.push(`Venue "${label}" has invalid price "${String(venue.price)}".`);
    }

    if (!isValidPhone(venue.phone)) {
      errors.push(
        `Venue "${label}" phone must be empty or contain only phone characters with at least 7 digits.`
      );
    }

    if (typeof venue.website !== "string") {
      errors.push(`Venue "${label}" website must be a string.`);
    } else if (venue.website.length > 0 && !isSafeHttpsUrl(venue.website)) {
      errors.push(`Venue "${label}" website must be empty or a valid https:// URL.`);
    }

    if (typeof venue.menuUrl !== "string") {
      errors.push(`Venue "${label}" menuUrl must be a string.`);
    } else if (venue.menuUrl.length > 0 && !isSafeHttpsUrl(venue.menuUrl)) {
      errors.push(`Venue "${label}" menuUrl must be empty or a valid https:// URL.`);
    }

    if (typeof venue.familyFriendly !== "boolean") {
      errors.push(`Venue "${label}" familyFriendly must be a boolean.`);
    }

    if (!isPlainObject(venue.image)) {
      errors.push(`Venue "${label}" is missing required image object.`);
    } else {
      if (typeof venue.image.src !== "string" || !LOCAL_IMAGE_SRC_RE.test(venue.image.src)) {
        errors.push(
          `Venue "${label}" image.src must be a relative "./assets/images/*.webp" path.`
        );
      }
      if (!isNonBlankString(venue.image.alt)) {
        errors.push(`Venue "${label}" image.alt must be a non-blank string.`);
      }
      if (typeof venue.image.kind !== "string" || !VALID_IMAGE_KIND_SET.has(venue.image.kind)) {
        errors.push(
          `Venue "${label}" image.kind must be one of ${VALID_IMAGE_KINDS.join(", ")}.`
        );
      }
      if (typeof venue.image.credit !== "string") {
        errors.push(`Venue "${label}" image.credit must be a string.`);
      }
      if (typeof venue.image.creditUrl !== "string") {
        errors.push(`Venue "${label}" image.creditUrl must be a string.`);
      } else if (venue.image.creditUrl.length > 0 && !isSafeHttpsUrl(venue.image.creditUrl)) {
        errors.push(
          `Venue "${label}" image.creditUrl must be empty or a valid https:// URL.`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate, deep-freeze, and activate a full catalog payload { meta, categories, pickerGroups, venues }.
 * Leaves existing catalog state untouched if validation fails.
 * @param {unknown} payload
 * @returns {{
 *   meta: Readonly<object>,
 *   categories: ReadonlyArray<object>,
 *   pickerGroups: ReadonlyArray<object>,
 *   venues: ReadonlyArray<object>,
 * }}
 */
export function setCatalogData(payload) {
  if (!isPlainObject(payload)) {
    throw new Error("Invalid catalog payload: expected object.");
  }

  const { meta, categories, pickerGroups, venues } = payload;

  if (
    !isPlainObject(meta) ||
    !isNonBlankString(meta.city) ||
    !isNonBlankString(meta.lastVerified) ||
    typeof meta.ratingFloor !== "number" ||
    meta.ratingFloor < RATING_FLOOR ||
    typeof meta.venueCount !== "number" ||
    !isNonBlankString(meta.disclaimer)
  ) {
    throw new Error("Invalid catalog metadata.");
  }

  if (
    !Array.isArray(categories) ||
    categories.length === 0 ||
    !categories.every((c) => isPlainObject(c) && isNonBlankString(c.id) && isNonBlankString(c.label))
  ) {
    throw new Error("Invalid catalog categories.");
  }

  const categoryIds = new Set(categories.map((c) => c.id));

  if (
    !Array.isArray(pickerGroups) ||
    pickerGroups.length === 0 ||
    !pickerGroups.every(
      (g) =>
        isPlainObject(g) &&
        isNonBlankString(g.id) &&
        isNonBlankString(g.label) &&
        isNonBlankString(g.description) &&
        Array.isArray(g.categories) &&
        g.categories.every((cid) => typeof cid === "string" && categoryIds.has(cid))
    )
  ) {
    throw new Error("Invalid catalog pickerGroups.");
  }

  const check = validateCatalog(venues, {
    validCategories: categoryIds,
  });

  if (!check.valid) {
    throw new Error(`Invalid catalog venues: ${check.errors.join(" ")}`);
  }

  const frozenMeta = deepCloneAndFreeze(meta);
  const frozenCategories = deepCloneAndFreeze(categories);
  const frozenPickerGroups = deepCloneAndFreeze(pickerGroups);
  const frozenVenues = deepCloneAndFreeze(venues);

  const venueById = new Map();
  for (const venue of frozenVenues) {
    venueById.set(venue.id, venue);
  }

  const pickerGroupMap = new Map();
  for (const group of frozenPickerGroups) {
    pickerGroupMap.set(group.id, new Set(group.categories));
  }

  catalogState = {
    loaded: true,
    meta: frozenMeta,
    categories: frozenCategories,
    pickerGroups: frozenPickerGroups,
    pickerGroupMap,
    venues: frozenVenues,
    venueById,
    validVenueIds: frozenVenues.map((v) => v.id),
  };

  return {
    meta: catalogState.meta,
    categories: catalogState.categories,
    pickerGroups: catalogState.pickerGroups,
    venues: catalogState.venues,
  };
}

/**
 * Load catalog data from ../data/venues.json via fetch (browser or custom fetchImpl).
 * @param {typeof globalThis.fetch} [fetchImpl]
 */
export async function loadCatalog(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") {
    throw new Error("Unable to load catalog: fetch implementation is unavailable.");
  }
  const response = await fetchImpl(DATA_URL);
  if (!response || !response.ok) {
    const status = response ? response.status : "unknown";
    throw new Error(`Failed to load catalog dataset (HTTP ${status}).`);
  }
  const payload = await response.json();
  return setCatalogData(payload);
}

export function getVenues() {
  return catalogState.venues;
}

export function getVenueById(id) {
  if (typeof id !== "string") {
    return null;
  }
  return catalogState.venueById.get(id) ?? null;
}

export function getValidVenueIds() {
  return new Set(catalogState.validVenueIds);
}

export function getCategories() {
  return catalogState.categories;
}

export function getPickerGroups() {
  return catalogState.pickerGroups;
}

export function getCatalogMeta() {
  return catalogState.meta;
}

function resolveEffectiveMinRating(minRating) {
  if (minRating === undefined || minRating === null || minRating === "") {
    return RATING_FLOOR;
  }
  const parsed = Number(minRating);
  if (!Number.isFinite(parsed) || parsed < RATING_FLOOR) {
    return RATING_FLOOR;
  }
  return parsed;
}

function toVisitedSet(visitedIds) {
  if (visitedIds instanceof Set) {
    return visitedIds;
  }
  if (
    visitedIds !== null &&
    visitedIds !== undefined &&
    typeof visitedIds !== "string" &&
    typeof visitedIds[Symbol.iterator] === "function"
  ) {
    return new Set(visitedIds);
  }
  return new Set();
}

function matchesCategoryFilter(venue, category) {
  if (category === "all" || category === "any") {
    return true;
  }
  if (category === "family") {
    return venue.familyFriendly === true;
  }
  const loadedGroupSet = catalogState.pickerGroupMap.get(category);
  if (loadedGroupSet && loadedGroupSet.size > 0) {
    return loadedGroupSet.has(venue.category);
  }
  if (Object.hasOwn(DEFAULT_BROAD_GROUP_CATEGORIES, category)) {
    return DEFAULT_BROAD_GROUP_CATEGORIES[category].has(venue.category);
  }
  return venue.category === category;
}

/**
 * Filter venues using logical AND across all active criteria, enforcing >=4.0 rating floor,
 * supporting broad groups ("all", "any", "food", "things-to-do", "family") and all 7 CVB category IDs,
 * and returning a fresh array sorted by rating desc, then name asc ("en" base sensitivity).
 * @param {{
 *   search?: string,
 *   category?: string,
 *   price?: string,
 *   minRating?: number | string,
 *   familyOnly?: boolean,
 *   hideVisited?: boolean,
 *   visitedIds?: Iterable<string> | Set<string> | string[],
 * }} [query]
 * @param {ReadonlyArray<object>} [venues]
 * @returns {Array<object>}
 */
export function filterVenues(query = {}, venues = getVenues()) {
  const safeQuery = isPlainObject(query) ? query : {};
  const source = Array.isArray(venues) ? venues : [];

  const needle = typeof safeQuery.search === "string" ? safeQuery.search.trim().toLowerCase() : "";
  const category =
    typeof safeQuery.category === "string" && safeQuery.category !== "" ? safeQuery.category : "all";
  const price =
    typeof safeQuery.price === "string" && safeQuery.price !== "" ? safeQuery.price : "all";
  const effectiveMinRating = resolveEffectiveMinRating(safeQuery.minRating);
  const familyOnly = safeQuery.familyOnly === true;
  const hideVisited = safeQuery.hideVisited === true;
  const visitedSet = hideVisited ? toVisitedSet(safeQuery.visitedIds) : null;

  const matches = source.filter((venue) => {
    if (!isPlainObject(venue)) {
      return false;
    }
    if (typeof venue.rating !== "number" || !Number.isFinite(venue.rating)) {
      return false;
    }
    if (venue.rating < effectiveMinRating) {
      return false;
    }
    if (!matchesCategoryFilter(venue, category)) {
      return false;
    }
    if (price !== "all" && venue.price !== price) {
      return false;
    }
    if (familyOnly && venue.familyFriendly !== true) {
      return false;
    }
    if (visitedSet && visitedSet.has(venue.id)) {
      return false;
    }
    if (needle.length > 0) {
      const haystack = `${venue.name ?? ""}\n${venue.summary ?? ""}\n${venue.area ?? ""}\n${venue.address ?? ""}\n${venue.hours ?? ""}\n${venue.phone ?? ""}`.toLowerCase();
      if (!haystack.includes(needle)) {
        return false;
      }
    }
    return true;
  });

  matches.sort(
    (a, b) =>
      b.rating - a.rating ||
      String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" })
  );

  return matches;
}

if (typeof process !== "undefined" && Boolean(process.versions?.node)) {
  const { readFileSync } = await import("node:fs");
  const raw = readFileSync(DATA_URL, "utf8");
  setCatalogData(JSON.parse(raw));
}
