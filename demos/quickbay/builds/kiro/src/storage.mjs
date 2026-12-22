// Storage: versioned browser-local persistence, safe backup import/export, confirmed reset. DOM-free.
import { createSampleAppointments, getServiceById, isValidIsoDate } from "./catalog.mjs";
import { ALL_STATUSES, validateAppointmentInput, validateScheduleInvariants } from "./scheduler.mjs";

export const STORAGE_KEY = "quickbay-admin:v1";
export const SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 65536;
export const MAX_APPOINTMENTS = 250;

const FORBIDDEN_KEYS = ["__proto__", "constructor", "prototype"];
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const STRING_FIELDS = ["id", "date", "bayId", "serviceId", "status", "customerName", "customerPhone", "vehicleMake", "vehicleModel", "licensePlate", "notes", "createdAt", "updatedAt"];

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
}

function stripControl(s) { return s.replace(CONTROL_RE, ""); }

function hasForbiddenKey(root) {
  const stack = [root];
  while (stack.length) {
    const value = stack.pop();
    if (value === null || typeof value !== "object") continue;
    if (Array.isArray(value)) { stack.push(...value); continue; }
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.includes(key) && Object.hasOwn(value, key)) return true;
      stack.push(value[key]);
    }
  }
  return false;
}

/** Default adapter around localStorage. Returns null when the browser denies access. */
export function getDefaultStorage() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return null;
    return {
      getItem: (k) => ls.getItem(k),
      setItem: (k, v) => ls.setItem(k, v),
      removeItem: (k) => ls.removeItem(k),
    };
  } catch {
    return null;
  }
}

function adapterOf(opts) {
  return opts && Object.hasOwn(opts, "storage") ? opts.storage : getDefaultStorage();
}

const MEMORY_NOTICE = "Browser storage is unavailable, so changes last only until you close this tab. Export a backup to keep them.";

function tryWrite(state, opts) {
  const storage = adapterOf(opts);
  if (!storage) return { health: "memory-only", notice: MEMORY_NOTICE };
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: SCHEMA_VERSION, appointments: state.appointments }));
    return { health: "available", notice: null };
  } catch {
    return { health: "memory-only", notice: MEMORY_NOTICE };
  }
}

/** Validates and rebuilds a state object from untrusted data. Never throws. */
export function sanitizeState(parsed) {
  if (!isPlainObject(parsed)) return { ok: false, error: "Backup must be a JSON object." };
  if (hasForbiddenKey(parsed)) return { ok: false, error: "Backup contains forbidden keys (__proto__, constructor, prototype)." };
  if (parsed.version !== SCHEMA_VERSION) return { ok: false, error: `Unsupported backup version. Expected version ${SCHEMA_VERSION}.` };
  if (!Array.isArray(parsed.appointments)) return { ok: false, error: "Backup must contain an appointments list." };
  if (parsed.appointments.length > MAX_APPOINTMENTS) {
    return { ok: false, error: `Backup has more than ${MAX_APPOINTMENTS} appointments.` };
  }
  const seen = new Set();
  const appointments = [];
  for (let i = 0; i < parsed.appointments.length; i++) {
    const raw = parsed.appointments[i];
    const label = `Appointment ${i + 1}`;
    if (!isPlainObject(raw)) return { ok: false, error: `${label} is not an object.` };
    const rec = {};
    for (const f of STRING_FIELDS) {
      const v = raw[f];
      if (v === undefined || v === null) rec[f] = "";
      else if (typeof v === "string") rec[f] = stripControl(v);
      else return { ok: false, error: `${label}: ${f} must be text.` };
    }
    for (const f of ["startMin", "vehicleYear"]) {
      if (!Number.isInteger(raw[f])) return { ok: false, error: `${label}: ${f} must be a whole number.` };
      rec[f] = raw[f];
    }
    if (rec.id.trim() === "" || rec.id.length > 64) return { ok: false, error: `${label}: id is missing or too long.` };
    if (seen.has(rec.id)) return { ok: false, error: `${label}: duplicate id.` };
    seen.add(rec.id);
    if (!ALL_STATUSES.includes(rec.status)) return { ok: false, error: `${label}: unknown status.` };
    if (!isValidIsoDate(rec.date)) return { ok: false, error: `${label}: invalid date.` };
    if (rec.createdAt.length > 40 || rec.updatedAt.length > 40) return { ok: false, error: `${label}: timestamp too long.` };
    const check = validateAppointmentInput(rec);
    if (!check.valid) return { ok: false, error: `${label}: ${check.errors[0]}` };
    const service = getServiceById(rec.serviceId);
    rec.durationMin = service.durationMin;
    rec.priceUsd = rec.status === "completed" && Number.isFinite(raw.priceUsd) && raw.priceUsd >= 0 && raw.priceUsd <= 10000
      ? raw.priceUsd
      : service.priceUsd;
    appointments.push({
      id: rec.id, date: rec.date, bayId: rec.bayId, serviceId: rec.serviceId, startMin: rec.startMin,
      durationMin: rec.durationMin, priceUsd: rec.priceUsd, status: rec.status,
      customerName: rec.customerName.trim(), customerPhone: rec.customerPhone.trim(),
      vehicleYear: rec.vehicleYear, vehicleMake: rec.vehicleMake.trim(), vehicleModel: rec.vehicleModel.trim(),
      licensePlate: rec.licensePlate.trim(), notes: rec.notes, createdAt: rec.createdAt, updatedAt: rec.updatedAt,
    });
  }
  const inv = validateScheduleInvariants(appointments);
  if (!inv.valid) return { ok: false, error: inv.errors[0] };
  return { ok: true, state: { version: SCHEMA_VERSION, appointments } };
}

export function createInitialState(todayDate) {
  return { version: SCHEMA_VERSION, appointments: createSampleAppointments(todayDate) };
}

export function loadState(todayDate, opts = {}) {
  const storage = adapterOf(opts);
  let raw = null;
  let readFailed = false;
  if (storage) {
    try { raw = storage.getItem(STORAGE_KEY); } catch { readFailed = true; }
  }
  if (!storage || readFailed) {
    return { state: createInitialState(todayDate), health: "memory-only", notice: MEMORY_NOTICE };
  }
  if (raw === null || raw === undefined) {
    const state = createInitialState(todayDate);
    const w = tryWrite(state, opts);
    return { state, health: w.health === "available" ? "seeded" : "memory-only", notice: w.notice };
  }
  let result = { ok: false };
  if (typeof raw === "string" && new TextEncoder().encode(raw).length <= MAX_IMPORT_BYTES * 4) {
    try { result = sanitizeState(JSON.parse(raw)); } catch { result = { ok: false }; }
  }
  if (result.ok) return { state: result.state, health: "available", notice: null };
  const state = createInitialState(todayDate);
  const w = tryWrite(state, opts);
  return {
    state,
    health: w.health === "available" ? "recovered" : "memory-only",
    notice: w.health === "available"
      ? "Saved schedule data was unreadable, so a fresh sample shop day was loaded."
      : w.notice,
  };
}

export function saveState(state, opts = {}) {
  return tryWrite(state, opts);
}

export function saveAppointments(state, appointments, opts = {}) {
  const next = { version: SCHEMA_VERSION, appointments };
  const w = tryWrite(next, opts);
  return { state: next, health: w.health, notice: w.notice };
}

export function exportStateJson(state) {
  return JSON.stringify({ version: SCHEMA_VERSION, appointments: state.appointments }, null, 2);
}

export function importStateJson(rawJson, opts = {}) {
  if (typeof rawJson !== "string") return { ok: false, error: "Backup file could not be read as text." };
  if (new TextEncoder().encode(rawJson).length > MAX_IMPORT_BYTES) {
    return { ok: false, error: "Backup is larger than 64 KB and was rejected." };
  }
  let parsed;
  try { parsed = JSON.parse(rawJson); } catch { return { ok: false, error: "Backup is not valid JSON." }; }
  const result = sanitizeState(parsed);
  if (!result.ok) return { ok: false, error: result.error };
  const warnings = [];
  const w = tryWrite(result.state, opts);
  if (w.notice) warnings.push(w.notice);
  return { ok: true, state: result.state, warnings, health: w.health };
}

export function resetState(todayDate, opts = {}) {
  if (opts.confirmed !== true) return { reset: false, state: opts.currentState };
  const state = createInitialState(todayDate);
  const w = tryWrite(state, opts);
  return { reset: true, state, health: w.health, notice: w.notice };
}
