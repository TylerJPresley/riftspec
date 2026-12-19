import test from "node:test";
import assert from "node:assert/strict";
import { createSampleAppointments } from "../src/catalog.mjs";
import {
  STORAGE_KEY,
  HOST_THEME_KEY,
  SCHEMA_VERSION,
  MAX_IMPORT_BYTES,
  MAX_APPOINTMENTS,
  createInitialState,
  loadState,
  saveState,
  saveAppointments,
  setThemePreference,
  exportStateJson,
  importStateJson,
  resetState,
} from "../src/storage.mjs";

const TODAY = "2026-06-15";

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  return {
    map,
    writes,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      writes.push({ key, value });
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

function createThrowingStorage(errorName, { failGet = false, failSet = true } = {}) {
  const makeErr = () => {
    const err = new Error(`Simulated ${errorName}`);
    err.name = errorName;
    return err;
  };
  return {
    getItem() {
      if (failGet) throw makeErr();
      return null;
    },
    setItem() {
      if (failSet) throw makeErr();
    },
    removeItem() {
      if (failSet) throw makeErr();
    },
  };
}

test("Storage constants match pinned QuickBay blueprint specification", () => {
  assert.equal(STORAGE_KEY, "quickbay-admin:v1");
  assert.equal(HOST_THEME_KEY, "riftspec-v3-theme");
  assert.equal(SCHEMA_VERSION, 1);
  assert.equal(MAX_IMPORT_BYTES, 65536);
  assert.equal(MAX_APPOINTMENTS, 250);
});

test("loadState seeds fresh sample day, adopts read-only riftspec-v3-theme fallback, and reloads persisted state", () => {
  // Default dark when empty
  const mem1 = createMemoryStorage();
  const res1 = loadState({ storage: mem1, todayDate: TODAY });
  assert.equal(res1.health, "seeded");
  assert.equal(res1.state.version, 1);
  assert.equal(res1.state.theme, "dark");
  assert.ok(res1.state.appointments.length >= 18);
  assert.ok(mem1.map.has(STORAGE_KEY));
  assert.equal(mem1.map.has(HOST_THEME_KEY), false);

  // Subsequent reload returns available
  const res1Reload = loadState(TODAY, { storage: mem1 });
  assert.equal(res1Reload.health, "available");
  assert.equal(res1Reload.notice, null);
  assert.deepEqual(res1Reload.state, res1.state);

  // Read-only fallback from riftspec-v3-theme on first launch
  const mem2 = createMemoryStorage({ [HOST_THEME_KEY]: "light" });
  const res2 = loadState(TODAY, { storage: mem2 });
  assert.equal(res2.health, "seeded");
  assert.equal(res2.state.theme, "light");

  // Switching theme writes ONLY to quickbay-admin:v1 and never mutates riftspec-v3-theme
  const themeRes = setThemePreference(res2.state, "dark", { storage: mem2 });
  assert.equal(themeRes.state.theme, "dark");
  assert.equal(mem2.map.get(HOST_THEME_KEY), "light");
  assert.equal(mem2.writes.some((w) => w.key === HOST_THEME_KEY), false);
  assert.throws(() => setThemePreference(res2.state, "neon", { storage: mem2 }), RangeError);
});

test("loadState recovers cleanly from corrupted JSON, wrong version, or invalid persisted state", () => {
  for (const corrupted of [
    "{not valid json",
    "[]",
    JSON.stringify({ version: 2, theme: "dark", appointments: [] }),
    JSON.stringify({ version: 1, theme: "dark", appointments: "not-an-array" }),
  ]) {
    const mem = createMemoryStorage({ [STORAGE_KEY]: corrupted });
    const res = loadState(TODAY, { storage: mem });
    assert.equal(res.health, "recovered");
    assert.ok(res.notice && res.notice.length > 0);
    assert.equal(res.state.version, 1);
    assert.ok(res.state.appointments.length >= 18);
  }
});

test("exportStateJson and importStateJson round-trip cleanly, strip control chars, and drop unknown keys", () => {
  const mem = createMemoryStorage();
  const initial = createInitialState(TODAY, { theme: "light" });
  saveState(initial, { storage: mem });

  const exported = exportStateJson(initial);
  const parsed = JSON.parse(exported);
  parsed.extraTopLevel = "should-be-dropped";
  parsed.appointments[0].extraField = "should-be-dropped";
  parsed.appointments[0].notes = "Clean\u0000\u0007\u001b note\u007f!";

  const imported = importStateJson(JSON.stringify(parsed), { todayDate: TODAY, storage: mem });
  assert.equal(imported.ok, true);
  assert.equal(imported.health, "available");
  assert.equal(imported.state.theme, "light");
  assert.equal("extraTopLevel" in imported.state, false);
  assert.equal("extraField" in imported.state.appointments[0], false);
  assert.equal(imported.state.appointments[0].notes, "Clean note!");
  assert.equal(JSON.parse(mem.getItem(STORAGE_KEY)).appointments[0].notes, "Clean note!");
});

test("importStateJson accepts exact 65,536-byte UTF-8 payloads and rejects 65,537-byte payloads", () => {
  const mem = createMemoryStorage();
  const basePayload = JSON.stringify({ version: 1, theme: "dark", appointments: [] });
  const exactPadLen = MAX_IMPORT_BYTES - new TextEncoder().encode(basePayload).length;
  const exact64Kb = basePayload + " ".repeat(exactPadLen);
  assert.equal(new TextEncoder().encode(exact64Kb).length, MAX_IMPORT_BYTES);
  const okRes = importStateJson(exact64Kb, { todayDate: TODAY, storage: mem });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.health, "available");

  const overByOne = `${exact64Kb} `;
  assert.equal(new TextEncoder().encode(overByOne).length, MAX_IMPORT_BYTES + 1);
  const failRes = importStateJson(overByOne, { todayDate: TODAY, storage: mem });
  assert.equal(failRes.ok, false);
});

test("importStateJson enforces 64 KB UTF-8 multibyte cap BEFORE JSON.parse", () => {
  const mem = createMemoryStorage();
  const baseline = createInitialState(TODAY);
  saveState(baseline, { storage: mem });
  const beforeRaw = mem.getItem(STORAGE_KEY);

  // 22,000 3-byte UTF-8 characters = 66,000 UTF-8 bytes (> 65,536) even though string.length is only ~22,004!
  const multibyteOverCap = `{"x":"${"\u2603".repeat(22000)}"}`;
  assert.ok(multibyteOverCap.length < MAX_IMPORT_BYTES);
  assert.ok(new TextEncoder().encode(multibyteOverCap).length > MAX_IMPORT_BYTES);

  const res = importStateJson(multibyteOverCap, { todayDate: TODAY, storage: mem });
  assert.equal(res.ok, false);
  assert.match(res.error, /64\s*KB|65,?536|size|large/i);
  assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);
});

test("importStateJson blocks prototype pollution (__proto__, constructor, prototype) and leaves existing state untouched", () => {
  const mem = createMemoryStorage();
  const baseline = createInitialState(TODAY);
  saveState(baseline, { storage: mem });
  const beforeRaw = mem.getItem(STORAGE_KEY);

  const attacks = [
    `{"version":1,"theme":"dark","appointments":[],"__proto__":{"polluted":true}}`,
    `{"version":1,"theme":"dark","appointments":[],"constructor":{"prototype":{"polluted":true}}}`,
    `{"version":1,"theme":"dark","appointments":[{"id":"a1","prototype":{"polluted":true}}]}`,
  ];

  for (const payload of attacks) {
    const res = importStateJson(payload, { todayDate: TODAY, storage: mem });
    assert.equal(res.ok, false, `Expected attack payload to fail: ${payload}`);
    assert.equal(({}).polluted, undefined);
    assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);
  }
});

test("importStateJson rejects overlapping active bays, duplicate in-bay vehicles, >250 appointments, and duplicate IDs atomically", () => {
  const mem = createMemoryStorage();
  const baseline = createInitialState(TODAY);
  saveState(baseline, { storage: mem });
  const beforeRaw = mem.getItem(STORAGE_KEY);

  const sample = createSampleAppointments(TODAY);

  // Overlapping active bookings
  const overlapping = {
    version: 1,
    theme: "dark",
    appointments: [
      sample[0],
      { ...sample[2], id: "apt-overlap-1", bayId: "bay-1", startMin: 570, status: "scheduled" },
      { ...sample[2], id: "apt-overlap-2", bayId: "bay-1", startMin: 585, status: "scheduled" },
    ],
  };
  const overlapRes = importStateJson(JSON.stringify(overlapping), { todayDate: TODAY, storage: mem });
  assert.equal(overlapRes.ok, false);
  assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);

  // Duplicate in-bay on same bay/date
  const dupInBay = {
    version: 1,
    theme: "dark",
    appointments: [
      { ...sample[2], id: "apt-inbay-1", bayId: "bay-1", startMin: 540, status: "in-bay" },
      { ...sample[2], id: "apt-inbay-2", bayId: "bay-1", startMin: 660, status: "in-bay" },
    ],
  };
  const dupInBayRes = importStateJson(JSON.stringify(dupInBay), { todayDate: TODAY, storage: mem });
  assert.equal(dupInBayRes.ok, false);
  assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);

  // Duplicate ID
  const dupId = {
    version: 1,
    theme: "dark",
    appointments: [
      { ...sample[0], id: "same-id", date: TODAY, bayId: "bay-1", startMin: 480, status: "completed" },
      { ...sample[0], id: "same-id", date: TODAY, bayId: "bay-2", startMin: 480, status: "completed" },
    ],
  };
  const dupIdRes = importStateJson(JSON.stringify(dupId), { todayDate: TODAY, storage: mem });
  assert.equal(dupIdRes.ok, false);

  // > 250 appointments cap
  const tooMany = {
    version: 1,
    theme: "dark",
    appointments: Array.from({ length: MAX_APPOINTMENTS + 1 }, (_, i) => ({
      id: `a-${i}`,
      date: TODAY,
      bayId: "bay-1",
      serviceId: "conventional-oil",
      startMin: 480,
      status: "completed",
      customerName: "X",
      customerPhone: "5551234",
      vehicleYear: 2020,
      vehicleMake: "A",
      vehicleModel: "B",
    })),
  };
  const tooManyRes = importStateJson(JSON.stringify(tooMany), { todayDate: TODAY, storage: mem });
  assert.equal(tooManyRes.ok, false);
  assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);
});

test("Storage handles SecurityError and QuotaExceededError gracefully with memory-only health", () => {
  const secStorage = createThrowingStorage("SecurityError", { failGet: true, failSet: true });
  const loaded = loadState({ storage: secStorage, todayDate: TODAY });
  assert.equal(loaded.health, "memory-only");
  assert.ok(loaded.notice);
  assert.ok(loaded.state.appointments.length >= 18);

  const quotaStorage = createThrowingStorage("QuotaExceededError", { failGet: false, failSet: true });
  const saved = saveState(loaded.state, { storage: quotaStorage });
  assert.equal(saved.ok, false);
  assert.equal(saved.health, "memory-only");
  assert.ok(saved.notice);

  const savedApts = saveAppointments(loaded.state, loaded.state.appointments, { storage: quotaStorage });
  assert.equal(savedApts.health, "memory-only");
});

test("resetState requires explicit confirmed: true and preserves theme when resetting to fresh sample day", () => {
  const mem = createMemoryStorage();
  const customState = {
    version: 1,
    theme: "light",
    appointments: [],
  };
  saveState(customState, { storage: mem });
  const beforeRaw = mem.getItem(STORAGE_KEY);

  // Without confirmation -> untouched
  const denied1 = resetState({ confirmed: false, currentState: customState, currentTheme: "light", storage: mem, todayDate: TODAY });
  assert.equal(denied1.reset, false);
  assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);

  const denied2 = resetState(TODAY, { currentState: customState, storage: mem });
  assert.equal(denied2.reset, false);
  assert.equal(mem.getItem(STORAGE_KEY), beforeRaw);

  // With confirmed: true -> regenerates sample day anchored to TODAY, preserving light theme
  const confirmed = resetState({ confirmed: true, currentTheme: "light", storage: mem, todayDate: TODAY });
  assert.equal(confirmed.reset, true);
  assert.equal(confirmed.health, "available");
  assert.equal(confirmed.state.theme, "light");
  assert.ok(confirmed.state.appointments.length >= 18);
  assert.equal(JSON.parse(mem.getItem(STORAGE_KEY)).appointments.length, confirmed.state.appointments.length);
});
