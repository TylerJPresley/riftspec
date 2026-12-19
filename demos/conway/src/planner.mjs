import { getCategories, getPickerGroups, getVenues } from "./catalog.mjs";

export const BROAD_PICKER_GROUPS = Object.freeze([
  "food",
  "things-to-do",
  "family",
  "any",
]);

export const FOOD_CATEGORIES = Object.freeze([
  "dining",
  "coffee-bakeries",
  "breweries-nightlife",
]);

export const THINGS_TO_DO_CATEGORIES = Object.freeze([
  "outdoors-trails",
  "arts-culture",
  "shopping",
  "active-recreation",
]);

const DEFAULT_CVB_CATEGORIES = Object.freeze([
  "coffee-bakeries",
  "dining",
  "breweries-nightlife",
  "outdoors-trails",
  "arts-culture",
  "shopping",
  "active-recreation",
]);

const BROAD_PICKER_GROUP_SET = new Set(BROAD_PICKER_GROUPS);
const FOOD_CATEGORY_SET = new Set(FOOD_CATEGORIES);
const THINGS_TO_DO_CATEGORY_SET = new Set(THINGS_TO_DO_CATEGORIES);
const MAX_RNG = 0.999999999999;
const EMPTY_PICK_NOTICE = "No venues match that category and price filter.";
const VISITED_FALLBACK_NOTICE =
  "All matching places have already been visited, so previously visited places were included.";

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toIdSet(values) {
  if (values instanceof Set) {
    return values;
  }
  if (
    values !== null &&
    values !== undefined &&
    typeof values !== "string" &&
    typeof values[Symbol.iterator] === "function"
  ) {
    return new Set(values);
  }
  return new Set();
}

function safeRandom(rng) {
  const fn = typeof rng === "function" ? rng : Math.random;
  const raw = fn();
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  if (raw >= MAX_RNG) {
    return MAX_RNG;
  }
  return raw;
}

function normalizeVenues(venues) {
  if (!Array.isArray(venues)) {
    return [];
  }
  return venues.filter(
    (venue) => isPlainObject(venue) && typeof venue.id === "string" && venue.id.length > 0
  );
}

function getKnownCategoryIds() {
  const loaded = getCategories();
  if (Array.isArray(loaded) && loaded.length > 0) {
    return new Set(loaded.map((c) => c.id));
  }
  return new Set(DEFAULT_CVB_CATEGORIES);
}

function getGroupCategorySet(groupId) {
  const loaded = getPickerGroups();
  if (Array.isArray(loaded)) {
    const found = loaded.find((g) => g.id === groupId);
    if (found && Array.isArray(found.categories) && found.categories.length > 0) {
      return new Set(found.categories);
    }
  }
  if (groupId === "food") {
    return FOOD_CATEGORY_SET;
  }
  if (groupId === "things-to-do") {
    return THINGS_TO_DO_CATEGORY_SET;
  }
  return null;
}

function matchesSelection(venue, selection) {
  if (selection === "any") {
    return true;
  }
  if (selection === "family") {
    return venue.familyFriendly === true;
  }
  if (selection === "food" || selection === "things-to-do") {
    const allowed = getGroupCategorySet(selection);
    return allowed !== null && typeof venue.category === "string" && allowed.has(venue.category);
  }
  return venue.category === selection;
}

/**
 * Return structured metadata for the 4 broad picker groups and 7 individual CVB categories.
 * @returns {{
 *   groups: ReadonlyArray<{ id: string, label: string, description: string, categories: ReadonlyArray<string>, kind: "group" }>,
 *   categories: ReadonlyArray<{ id: string, label: string, kind: "category" }>,
 * }}
 */
export function getPickerOptions() {
  const groups = getPickerGroups().map((group) =>
    Object.freeze({
      id: group.id,
      label: group.label,
      description: group.description,
      categories: Object.freeze([...group.categories]),
      kind: "group",
    })
  );

  const categories = getCategories().map((category) =>
    Object.freeze({
      id: category.id,
      label: category.label,
      kind: "category",
    })
  );

  return Object.freeze({
    groups: Object.freeze(groups),
    categories: Object.freeze(categories),
  });
}

/**
 * Pick one random venue from any of the 4 broad groups ("food", "things-to-do", "family", "any")
 * or 7 individual CVB categories, with optional price filtering, skipVisited fallback,
 * anti-repeat exclusion against lastVenueId (or excludeId), and safe RNG clamping.
 * Accepts `selection` (canonical) or `target` (alias) for the chosen group/category.
 * @param {{
 *   venues?: ReadonlyArray<object>,
 *   selection?: string,
 *   target?: string,
 *   price?: string | null,
 *   skipVisited?: boolean,
 *   visitedIds?: Iterable<string> | Set<string> | string[],
 *   lastVenueId?: string | null,
 *   excludeId?: string | null,
 *   rng?: () => number,
 * }} [options]
 * @returns {{
 *   selection: string,
 *   venue: object | null,
 *   candidateCount: number,
 *   fallbackUsed: boolean,
 *   notice: string | null,
 * }}
 */
export function pickRandomVenue(options = {}) {
  const safeOptions = isPlainObject(options) ? options : {};
  const {
    venues = getVenues(),
    price = "all",
    skipVisited = false,
    visitedIds = [],
    lastVenueId = null,
    excludeId = null,
    rng = Math.random,
  } = safeOptions;

  const hasSelection = Object.hasOwn(safeOptions, "selection") && safeOptions.selection !== undefined;
  const hasTarget = Object.hasOwn(safeOptions, "target") && safeOptions.target !== undefined;
  const selection = hasSelection ? safeOptions.selection : hasTarget ? safeOptions.target : "any";

  const knownCategories = getKnownCategoryIds();
  if (
    typeof selection !== "string" ||
    (!BROAD_PICKER_GROUP_SET.has(selection) && !knownCategories.has(selection))
  ) {
    throw new RangeError(`Unknown picker selection: "${String(selection)}"`);
  }

  const venueList = normalizeVenues(venues);
  const activePrice =
    typeof price === "string" && price !== "" && price !== "all" ? price : null;

  const matchingPool = venueList.filter((venue) => {
    if (!matchesSelection(venue, selection)) {
      return false;
    }
    if (activePrice !== null && venue.price !== activePrice) {
      return false;
    }
    return true;
  });

  if (matchingPool.length === 0) {
    return {
      selection,
      venue: null,
      candidateCount: 0,
      fallbackUsed: false,
      notice: EMPTY_PICK_NOTICE,
    };
  }

  let activePool = matchingPool;
  let fallbackUsed = false;
  let notice = null;

  if (skipVisited === true) {
    const visitedSet = toIdSet(visitedIds);
    const unvisitedPool = matchingPool.filter((venue) => !visitedSet.has(venue.id));
    if (unvisitedPool.length > 0) {
      activePool = unvisitedPool;
    } else {
      activePool = matchingPool;
      fallbackUsed = true;
      notice = VISITED_FALLBACK_NOTICE;
    }
  }

  const candidateCount = activePool.length;
  const antiRepeatId =
    typeof lastVenueId === "string" && lastVenueId.length > 0
      ? lastVenueId
      : typeof excludeId === "string" && excludeId.length > 0
        ? excludeId
        : null;

  let drawPool = activePool;
  if (candidateCount >= 2 && antiRepeatId !== null) {
    const withoutLast = activePool.filter((venue) => venue.id !== antiRepeatId);
    if (withoutLast.length > 0) {
      drawPool = withoutLast;
    }
  }

  const index = Math.floor(safeRandom(rng) * drawPool.length);

  return {
    selection,
    venue: drawPool[index],
    candidateCount,
    fallbackUsed,
    notice,
  };
}
