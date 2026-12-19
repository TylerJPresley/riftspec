import test from "node:test";
import assert from "node:assert/strict";

import {
  STORAGE_KEY,
  HOST_THEME_KEY,
  SCHEMA_VERSION,
  MAX_IMPORT_BYTES,
  MAX_NOTE_LENGTH,
  MAX_COLLECTION_ENTRIES,
  VALID_THEMES,
  createDefaultState,
  loadState,
  saveState,
  toggleFavorite,
  toggleVisited,
  setVenueNote,
  setThemePreference,
  exportStateJson,
  importStateJson,
  resetState,
} from "../src/storage.mjs";

const SAMPLE_VENUES = new Set([
  "round-mountain-coffee",
  "pasta-grill",
  "the-rogue-roundabout",
  "streetside-creperie",
  "hollys-country-cooking",
  "kings-live-music",
  "leflers-fashion",
  "shoothouse-usa",
  "good-day-pottery",
  "fiocchi-shooting-sports-complex",
  "mikes-place",
]);

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const writes = [];
  const removals = [];
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      writes.push({ key, value: String(value) });
      store.set(key, String(value));
    },
    removeItem(key) {
      removals.push(key);
      store.delete(key);
    },
    _store: store,
    _writes: writes,
    _removals: removals,
  };
}

function createThrowingStorage(
  errorName = "SecurityError",
  throwOn = ["getItem", "setItem", "removeItem"],
) {
  const makeErr = () => {
    const err = new Error(`Simulated ${errorName}`);
    err.name = errorName;
    return err;
  };
  const mem = createMemoryStorage();
  return {
    getItem(key) {
      if (throwOn.includes("getItem")) throw makeErr();
      return mem.getItem(key);
    },
    setItem(key, value) {
      if (throwOn.includes("setItem")) throw makeErr();
      return mem.setItem(key, value);
    },
    removeItem(key) {
      if (throwOn.includes("removeItem")) throw makeErr();
      return mem.removeItem(key);
    },
    _mem: mem,
  };
}

test("constants and createDefaultState match simplified v0.2.0 schema v1 contract", () => {
  assert.equal(STORAGE_KEY, "explore-conway:v1");
  assert.equal(HOST_THEME_KEY, "riftspec-v3-theme");
  assert.equal(SCHEMA_VERSION, 1);
  assert.equal(MAX_IMPORT_BYTES, 65536);
  assert.equal(MAX_NOTE_LENGTH, 280);
  assert.equal(MAX_COLLECTION_ENTRIES, 100);
  assert.deepStrictEqual(VALID_THEMES, ["system", "dark", "light"]);
  assert.equal(Object.isFrozen(VALID_THEMES), true);

  const def = createDefaultState();
  assert.deepStrictEqual(def, {
    version: 1,
    theme: "system",
    favorites: [],
    visited: [],
    notes: {},
  });
  assert.equal(Object.hasOwn(def, "savedItineraries"), false);
});

test("loadState returns defaults when empty and reads riftspec-v3-theme read-only", () => {
  const emptyStorage = createMemoryStorage();
  const resEmpty = loadState({
    storage: emptyStorage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(resEmpty.health, "available");
  assert.equal(resEmpty.notice, null);
  assert.deepStrictEqual(resEmpty.state, createDefaultState());
  assert.equal(emptyStorage._writes.length, 0);

  for (const [hostValue, expected] of [
    ["light", "light"],
    ["obsidian-light", "light"],
    ["riftspec-light", "light"],
    ["dark", "dark"],
    ["obsidian-dark", "dark"],
    ["riftspec-dark", "dark"],
    ["unknown-theme", "system"],
  ]) {
    const s = createMemoryStorage({ [HOST_THEME_KEY]: hostValue });
    const res = loadState({
      storage: s,
      validVenueIds: SAMPLE_VENUES,
    });
    assert.equal(res.health, "available");
    assert.equal(res.state.theme, expected);
    assert.equal(s._writes.length, 0, "must never write on initial seed load");
    assert.equal(s.getItem(HOST_THEME_KEY), hostValue);
  }

  // Persisted explore-conway:v1 theme takes precedence over host theme
  const seeded = createMemoryStorage({
    [HOST_THEME_KEY]: "obsidian-light",
    [STORAGE_KEY]: JSON.stringify({ ...createDefaultState(), theme: "dark" }),
  });
  const resExisting = loadState({
    storage: seeded,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(resExisting.state.theme, "dark");
  assert.equal(resExisting.health, "available");
});

test("backward tolerance: loadState and importStateJson silently drop legacy savedItineraries without corruption", () => {
  const legacyPayload = {
    version: 1,
    theme: "dark",
    favorites: ["round-mountain-coffee", "pasta-grill"],
    visited: ["hollys-country-cooking"],
    notes: {
      "round-mountain-coffee": "Try the cortado",
    },
    savedItineraries: [
      {
        id: "itin-legacy-1",
        name: "Coffee & Local Eats — 2026-12-18",
        presetId: "coffee-eats",
        stops: {
          morning: "round-mountain-coffee",
          lunch: "hollys-country-cooking",
          afternoon: "good-day-pottery",
          dinner: "pasta-grill",
        },
        savedAt: "2026-12-18T12:00:00.000Z",
      },
    ],
  };

  // Existing localStorage with legacy savedItineraries loads as health: "available" with notice: null
  const storage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify(legacyPayload),
  });
  const loaded = loadState({
    storage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(loaded.health, "available");
  assert.equal(loaded.notice, null);
  assert.deepStrictEqual(loaded.state, {
    version: 1,
    theme: "dark",
    favorites: ["round-mountain-coffee", "pasta-grill"],
    visited: ["hollys-country-cooking"],
    notes: {
      "round-mountain-coffee": "Try the cortado",
    },
  });
  assert.equal(Object.hasOwn(loaded.state, "savedItineraries"), false);

  // Legacy v1 JSON backup import succeeds with 0 warnings and persists clean state without savedItineraries
  const importStorage = createMemoryStorage();
  const imported = importStateJson(JSON.stringify(legacyPayload), {
    storage: importStorage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(imported.ok, true);
  assert.deepStrictEqual(imported.warnings, []);
  assert.deepStrictEqual(imported.state, loaded.state);
  assert.equal(Object.hasOwn(imported.state, "savedItineraries"), false);

  const persisted = JSON.parse(importStorage.getItem(STORAGE_KEY));
  assert.deepStrictEqual(persisted, loaded.state);
  assert.equal(Object.hasOwn(persisted, "savedItineraries"), false);
});

test("loadState recovers cleanly from corrupted JSON, non-object roots, and unknown schema versions", () => {
  const corruptedPayloads = [
    "{not valid json",
    "[]",
    "null",
    "42",
    '"plain string"',
    JSON.stringify({ version: 2, theme: "dark", favorites: ["round-mountain-coffee"] }),
    JSON.stringify({ version: 0, theme: "light" }),
    JSON.stringify({ theme: "dark", favorites: [] }),
  ];

  for (const payload of corruptedPayloads) {
    const storage = createMemoryStorage({ [STORAGE_KEY]: payload });
    const result = loadState({
      storage,
      validVenueIds: SAMPLE_VENUES,
    });
    assert.equal(result.health, "recovered", `expected recovered for payload: ${payload}`);
    assert.equal(typeof result.notice, "string");
    assert.ok(result.notice.length > 0);
    assert.deepStrictEqual(result.state, createDefaultState());
    // Overwrites corrupted storage with clean v1 JSON
    const persisted = JSON.parse(storage.getItem(STORAGE_KEY));
    assert.deepStrictEqual(persisted, createDefaultState());
  }
});

test("loadState prunes stale unknown venue IDs and recovers cleanly", () => {
  const stale = {
    version: 1,
    theme: "dark",
    favorites: ["round-mountain-coffee", "closed-venue"],
    visited: ["pasta-grill", "retired-spot"],
    notes: {
      "round-mountain-coffee": "Great espresso",
      "closed-venue": "No longer open",
    },
  };

  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(stale) });
  const result = loadState({
    storage,
    validVenueIds: SAMPLE_VENUES,
  });

  assert.equal(result.health, "recovered");
  assert.ok(result.notice);
  assert.deepStrictEqual(result.state.favorites, ["round-mountain-coffee"]);
  assert.deepStrictEqual(result.state.visited, ["pasta-grill"]);
  assert.deepStrictEqual(result.state.notes, { "round-mountain-coffee": "Great espresso" });
});

test("private-mode SecurityError and QuotaExceededError fall back cleanly to memory-only", () => {
  const secStorage = createThrowingStorage("SecurityError");

  const loaded = loadState({
    storage: secStorage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(loaded.health, "memory-only");
  assert.ok(loaded.notice);
  assert.deepStrictEqual(loaded.state, createDefaultState());

  const saved = saveState(loaded.state, {
    storage: secStorage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(saved.ok, false);
  assert.equal(saved.health, "memory-only");
  assert.ok(saved.notice);

  const quotaStorage = createThrowingStorage("QuotaExceededError", ["setItem"]);
  const nextState = toggleFavorite(loaded.state, "round-mountain-coffee", {
    validVenueIds: SAMPLE_VENUES,
  });
  const quotaSave = saveState(nextState, {
    storage: quotaStorage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(quotaSave.ok, false);
  assert.equal(quotaSave.health, "memory-only");
  assert.match(quotaSave.notice, /quota|memory/i);
  assert.deepStrictEqual(quotaSave.state.favorites, ["round-mountain-coffee"]);

  const resetRes = resetState({ confirmed: true, storage: secStorage });
  assert.equal(resetRes.reset, true);
  assert.equal(resetRes.health, "memory-only");
  assert.deepStrictEqual(resetRes.state, createDefaultState());

  const nullLoad = loadState({ storage: null, validVenueIds: SAMPLE_VENUES });
  assert.equal(nullLoad.health, "memory-only");
});

test("saveState writes strictly to explore-conway:v1 and never mutates riftspec-v3-theme", () => {
  const storage = createMemoryStorage({ [HOST_THEME_KEY]: "obsidian-dark" });
  let state = createDefaultState();
  state = setThemePreference(state, "light");
  state = toggleFavorite(state, "pasta-grill", { validVenueIds: SAMPLE_VENUES });

  const res = saveState(state, {
    storage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(res.ok, true);
  assert.equal(res.health, "available");
  assert.equal(res.notice, null);
  assert.equal(storage.getItem(HOST_THEME_KEY), "obsidian-dark");
  assert.ok(storage._writes.every((w) => w.key === STORAGE_KEY));
});

test("toggleFavorite, toggleVisited, and setThemePreference are immutable and enforce 100-entry cap", () => {
  const base = createDefaultState();
  const s1 = toggleFavorite(base, "round-mountain-coffee", { validVenueIds: SAMPLE_VENUES });
  assert.deepStrictEqual(base.favorites, []);
  assert.deepStrictEqual(s1.favorites, ["round-mountain-coffee"]);

  // Toggle off
  const s2 = toggleFavorite(s1, "round-mountain-coffee", { validVenueIds: SAMPLE_VENUES });
  assert.deepStrictEqual(s2.favorites, []);

  // Reject unknown venue ID
  const sUnknown = toggleFavorite(s1, "not-a-real-venue", { validVenueIds: SAMPLE_VENUES });
  assert.deepStrictEqual(sUnknown.favorites, ["round-mountain-coffee"]);

  // Visited toggle
  const v1 = toggleVisited(base, "pasta-grill", { validVenueIds: SAMPLE_VENUES });
  assert.deepStrictEqual(base.visited, []);
  assert.deepStrictEqual(v1.visited, ["pasta-grill"]);
  const v2 = toggleVisited(v1, "pasta-grill", { validVenueIds: SAMPLE_VENUES });
  assert.deepStrictEqual(v2.visited, []);

  // 100-entry cap on favorites and visited
  const manyIds = new Set(Array.from({ length: 110 }, (_, i) => `venue-${i}`));
  let favState = createDefaultState();
  let visState = createDefaultState();
  for (const id of manyIds) {
    favState = toggleFavorite(favState, id, { validVenueIds: manyIds });
    visState = toggleVisited(visState, id, { validVenueIds: manyIds });
  }
  assert.equal(favState.favorites.length, 100);
  assert.equal(visState.visited.length, 100);

  // Theme preference validation
  const t1 = setThemePreference(base, "dark");
  assert.equal(t1.theme, "dark");
  assert.equal(base.theme, "system");
  const tInvalid = setThemePreference(t1, "neon-pink");
  assert.equal(tInvalid.theme, "dark");
});

test("setVenueNote strips control chars, preserves inert text, caps at 280 chars and 100 entries, deletes on empty", () => {
  const base = createDefaultState();
  const rawNote = "  <script>alert(1)</script>\u0000\u0007\u001F\u007F\nLine 2  ";
  const s1 = setVenueNote(base, "round-mountain-coffee", rawNote, {
    validVenueIds: SAMPLE_VENUES,
  });
  assert.deepStrictEqual(base.notes, {});
  assert.equal(s1.notes["round-mountain-coffee"], "<script>alert(1)</script>\nLine 2");

  // Cap at 280 chars
  const longNote = "x".repeat(350);
  const sLong = setVenueNote(s1, "pasta-grill", longNote, { validVenueIds: SAMPLE_VENUES });
  assert.equal(sLong.notes["pasta-grill"].length, 280);

  // Delete when blank/whitespace
  const sCleared = setVenueNote(sLong, "pasta-grill", "   \u0000  ", {
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(Object.hasOwn(sCleared.notes, "pasta-grill"), false);
  assert.equal(Object.hasOwn(sCleared.notes, "round-mountain-coffee"), true);

  // Ignore unknown venue
  const sUnknown = setVenueNote(s1, "fake-venue", "hello", { validVenueIds: SAMPLE_VENUES });
  assert.equal(Object.hasOwn(sUnknown.notes, "fake-venue"), false);

  // 100-entry cap on notes
  const manyIds = new Set(Array.from({ length: 105 }, (_, i) => `venue-${i}`));
  let noteState = createDefaultState();
  for (const id of manyIds) {
    noteState = setVenueNote(noteState, id, `Note for ${id}`, { validVenueIds: manyIds });
  }
  assert.equal(Object.keys(noteState.notes).length, 100);
});

test("exportStateJson and importStateJson round-trip cleanly with 0 warnings", () => {
  let state = createDefaultState();
  state = setThemePreference(state, "dark");
  state = toggleFavorite(state, "round-mountain-coffee", { validVenueIds: SAMPLE_VENUES });
  state = toggleVisited(state, "pasta-grill", { validVenueIds: SAMPLE_VENUES });
  state = setVenueNote(state, "round-mountain-coffee", "Best cortado in Conway", {
    validVenueIds: SAMPLE_VENUES,
  });

  const json = exportStateJson(state);
  assert.ok(json.includes("\n"), "export should be formatted JSON");

  const storage = createMemoryStorage();
  const imported = importStateJson(json, {
    storage,
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(imported.ok, true);
  assert.deepStrictEqual(imported.warnings, []);
  assert.deepStrictEqual(imported.state, state);
  assert.deepStrictEqual(JSON.parse(storage.getItem(STORAGE_KEY)), state);
});

test("importStateJson enforces 64 KB UTF-8 byte cap before JSON.parse, including multi-byte UTF-8", () => {
  // Exact 65,536-byte valid JSON succeeds
  const prefix = '{"version":1,"theme":"dark","favorites":[],"visited":[],"notes":{},"pad":"';
  const suffix = '"}';
  const padLen = MAX_IMPORT_BYTES - prefix.length - suffix.length;
  const exact64k = `${prefix}${"a".repeat(padLen)}${suffix}`;
  assert.equal(new TextEncoder().encode(exact64k).length, 65536);
  const okRes = importStateJson(exact64k, {
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(okRes.ok, true);

  // 65,537 bytes of invalid JSON is rejected for SIZE (proving byte check runs before JSON.parse)
  const over64kBroken = `{${"x".repeat(MAX_IMPORT_BYTES)}`;
  assert.equal(new TextEncoder().encode(over64kBroken).length, 65537);
  const sizeErr = importStateJson(over64kBroken, {
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(sizeErr.ok, false);
  assert.match(sizeErr.error, /64\s*KB|65,536|size|limit/i);

  // Multi-byte UTF-8: JS .length <= 65536, but UTF-8 byte length > 65536 -> rejected
  // 22,000 copies of '€' (3 UTF-8 bytes each = 66,000 bytes, JS length = 22,000)
  const multiBytePayload = `{"version":1,"pad":"${"€".repeat(22000)}"}`;
  assert.ok(multiBytePayload.length < 65536);
  assert.ok(new TextEncoder().encode(multiBytePayload).length > 65536);
  const mbRes = importStateJson(multiBytePayload, {
    validVenueIds: SAMPLE_VENUES,
  });
  assert.equal(mbRes.ok, false);
  assert.match(mbRes.error, /64\s*KB|65,536|size|limit/i);
});

test("importStateJson rejects invalid payloads without modifying existing persisted storage", () => {
  const existing = toggleFavorite(createDefaultState(), "pasta-grill", {
    validVenueIds: SAMPLE_VENUES,
  });
  const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(existing) });
  const initialWrites = storage._writes.length;

  const invalidPayloads = [
    "{broken",
    "null",
    "[]",
    "123",
    '"hello"',
    JSON.stringify({ version: 2, theme: "dark" }),
    JSON.stringify({ version: "1", theme: "dark" }),
    JSON.stringify({ theme: "dark" }),
    `{${"z".repeat(70000)}`,
  ];

  for (const payload of invalidPayloads) {
    const res = importStateJson(payload, {
      storage,
      validVenueIds: SAMPLE_VENUES,
    });
    assert.equal(res.ok, false);
    assert.equal(typeof res.error, "string");
    assert.ok(res.error.length > 0);
  }

  assert.equal(storage._writes.length, initialWrites);
  assert.deepStrictEqual(JSON.parse(storage.getItem(STORAGE_KEY)), existing);
});

test("importStateJson strips __proto__/constructor/prototype safely, prunes unknown IDs, and enforces caps", () => {
  const hostile =
    '{"version":1,"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},' +
    '"unknownTopLevel":true,"savedItineraries":[{"id":"legacy"}],"theme":"dark",' +
    '"favorites":["round-mountain-coffee","closed-venue","round-mountain-coffee"],' +
    '"visited":["pasta-grill","ghost-spot"],' +
    '"notes":{"__proto__":"evil","constructor":"evil","prototype":"evil","round-mountain-coffee":"<script>alert(1)</script>\\u0000","closed-venue":"drop me"}}';

  const res = importStateJson(hostile, {
    validVenueIds: SAMPLE_VENUES,
  });

  assert.equal(res.ok, true);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.hasOwn(res.state, "__proto__"), false);
  assert.equal(Object.hasOwn(res.state, "constructor"), false);
  assert.equal(Object.hasOwn(res.state, "prototype"), false);
  assert.equal(Object.hasOwn(res.state, "unknownTopLevel"), false);
  assert.equal(Object.hasOwn(res.state, "savedItineraries"), false);
  assert.equal(Object.hasOwn(res.state.notes, "__proto__"), false);
  assert.equal(Object.hasOwn(res.state.notes, "constructor"), false);
  assert.equal(Object.hasOwn(res.state.notes, "prototype"), false);

  assert.deepStrictEqual(res.state.favorites, ["round-mountain-coffee"]);
  assert.deepStrictEqual(res.state.visited, ["pasta-grill"]);
  assert.deepStrictEqual(res.state.notes, {
    "round-mountain-coffee": "<script>alert(1)</script>",
  });
  assert.ok(res.warnings.length >= 3, "should warn about pruned unknown IDs");

  // Enforce 100-entry and 280-char caps during import
  const manyIds = new Set(Array.from({ length: 120 }, (_, i) => `v-${i}`));
  const oversizedCollections = {
    version: 1,
    theme: "light",
    favorites: Array.from(manyIds),
    visited: Array.from(manyIds),
    notes: Object.fromEntries(Array.from(manyIds, (id) => [id, "n".repeat(310)])),
  };
  const capRes = importStateJson(JSON.stringify(oversizedCollections), {
    validVenueIds: manyIds,
  });
  assert.equal(capRes.ok, true);
  assert.equal(capRes.state.favorites.length, 100);
  assert.equal(capRes.state.visited.length, 100);
  assert.equal(Object.keys(capRes.state.notes).length, 100);
  assert.equal(capRes.state.notes["v-0"].length, 280);
  assert.ok(capRes.warnings.length > 0);
});

test("resetState requires { confirmed: true } and leaves storage intact otherwise", () => {
  const existing = toggleFavorite(createDefaultState(), "mikes-place", {
    validVenueIds: SAMPLE_VENUES,
  });
  const storage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify(existing),
    [HOST_THEME_KEY]: "obsidian-dark",
  });

  // Unconfirmed calls must NOT touch storage
  for (const opts of [
    { storage, validVenueIds: SAMPLE_VENUES },
    { confirmed: false, storage, validVenueIds: SAMPLE_VENUES },
    { confirmed: "true", storage, validVenueIds: SAMPLE_VENUES },
    { confirmed: 1, storage, validVenueIds: SAMPLE_VENUES },
  ]) {
    const res = resetState(opts);
    assert.equal(res.reset, false);
    assert.deepStrictEqual(res.state, existing);
    assert.equal(storage._removals.length, 0);
    assert.equal(storage._writes.length, 0);
    assert.ok(storage.getItem(STORAGE_KEY));
  }

  // Confirmed call removes only explore-conway:v1 and preserves host theme key
  const confirmedRes = resetState({ confirmed: true, storage });
  assert.equal(confirmedRes.reset, true);
  assert.equal(confirmedRes.health, "available");
  assert.equal(confirmedRes.notice, null);
  assert.deepStrictEqual(confirmedRes.state, createDefaultState());
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.deepStrictEqual(storage._removals, [STORAGE_KEY]);
  assert.equal(storage.getItem(HOST_THEME_KEY), "obsidian-dark");
});

test("defaults validate against real Catalog venue IDs without explicit opts", () => {
  const s1 = toggleFavorite(createDefaultState(), "round-mountain-coffee");
  assert.deepStrictEqual(s1.favorites, ["round-mountain-coffee"]);

  const s2 = toggleFavorite(s1, "wunderhaus");
  assert.deepStrictEqual(s2.favorites, ["round-mountain-coffee"]);

  const backup = JSON.stringify({
    version: 1,
    theme: "dark",
    favorites: ["round-mountain-coffee", "purple-cow"],
    visited: ["pasta-grill"],
    notes: {
      "round-mountain-coffee": "House espresso",
      "purple-cow": "Closed",
    },
    savedItineraries: [
      {
        id: "real-itin",
        name: "Legacy",
        presetId: "range-day",
        stops: {
          morning: "round-mountain-coffee",
          lunch: "hollys-country-cooking",
          afternoon: "fiocchi-shooting-sports-complex",
          dinner: "pasta-grill",
        },
      },
    ],
  });

  const storage = createMemoryStorage();
  const imported = importStateJson(backup, { storage });
  assert.equal(imported.ok, true);
  assert.deepStrictEqual(imported.state.favorites, ["round-mountain-coffee"]);
  assert.deepStrictEqual(imported.state.visited, ["pasta-grill"]);
  assert.deepStrictEqual(imported.state.notes, { "round-mountain-coffee": "House espresso" });
  assert.equal(Object.hasOwn(imported.state, "savedItineraries"), false);
  assert.ok(imported.warnings.length >= 2);
});
