// SPDX-License-Identifier: MIT
/**
 * QuickBay Auto Service — Storage (Layer 3: rsb-detail-storage.md)
 *
 * Browser-local persistence under `localStorage["quickbay-admin:v1"]`,
 * prototype-pollution-safe backup export and import under a 64 KB UTF-8 cap,
 * memory-only private-mode resilience, and confirmation-gated reset to a
 * fresh sample shop day.
 *
 * This module never reads or writes `riftspec-v3-theme` and never persists
 * theme preferences.
 */

import {
  createSampleAppointments,
  getServiceById,
  getShopHours,
  getValidBayIds,
  getValidServiceIds,
} from "./catalog.mjs";
import { ALL_STATUSES, validateAppointmentInput, validateScheduleInvariants } from "./scheduler.mjs";

export const STORAGE_KEY = "quickbay-admin:v1";
export const SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 65536;
export const MAX_APPOINTMENTS = 250;

const FORBIDDEN_KEYS = Object.freeze(["__proto__", "constructor", "prototype"]);

const APPOINTMENT_KEYS = Object.freeze([
  "id",
  "date",
  "bayId",
  "serviceId",
  "startMin",
  "durationMin",
  "priceUsd",
  "status",
  "customerName",
  "customerPhone",
  "vehicleYear",
  "vehicleMake",
  "vehicleModel",
  "licensePlate",
  "notes",
  "createdAt",
  "updatedAt",
]);

const STRING_FIELDS = Object.freeze([
  "date",
  "bayId",
  "serviceId",
  "status",
  "customerName",
  "customerPhone",
  "vehicleMake",
  "vehicleModel",
  "licensePlate",
  "notes",
  "createdAt",
  "updatedAt",
]);

const HEALTH = Object.freeze({
  AVAILABLE: "available",
  SEEDED: "seeded",
  RECOVERED: "recovered",
  MEMORY_ONLY: "memory-only",
});

export const STORAGE_HEALTH = HEALTH;

/**
 * Strip ASCII control characters (0x00-0x08, 0x0B-0x0C, 0x0E-0x1F, 0x7F)
 * while preserving tab, newline, and carriage return.
 */
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function stripControlChars(value) {
  if (typeof value !== "string") return "";
  return value.replace(CONTROL_CHAR_RE, "");
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Recursively reject `__proto__`, `constructor`, and `prototype` own keys. */
export function hasForbiddenKey(value) {
  if (Array.isArray(value)) {
    return value.some((entry) => hasForbiddenKey(entry));
  }
  if (!isPlainObject(value)) return false;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.includes(key)) return true;
    if (hasForbiddenKey(value[key])) return true;
  }
  return false;
}

/**
 * Resolve a storage adapter, defaulting to a guarded accessor around
 * `globalThis.localStorage`. Every access is wrapped so private-mode
 * `SecurityError` and `QuotaExceededError` degrade to memory-only operation.
 */
export function createStorageAdapter(storage = undefined) {
  let backing = null;
  let useMemory = false;

  if (storage && typeof storage === "object") {
    backing = storage;
  } else {
    try {
      const candidate = globalThis.localStorage;
      if (candidate && typeof candidate.getItem === "function") backing = candidate;
    } catch {
      backing = null;
    }
    useMemory = backing === null;
  }

  const memory = new Map();

  return {
    kind: useMemory ? "memory" : "local",
    getItem(key) {
      if (useMemory) return memory.has(key) ? memory.get(key) : null;
      try {
        return backing.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      if (useMemory) {
        memory.set(key, value);
        return true;
      }
      try {
        backing.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
    removeItem(key) {
      if (useMemory) {
        memory.delete(key);
        return true;
      }
      try {
        backing.removeItem(key);
        return true;
      } catch {
        return false;
      }
    },
  };
}

function buildState(appointments) {
  return { version: SCHEMA_VERSION, appointments };
}

/** Fresh sample-day state anchored to a caller-supplied local date. */
export function createInitialState(todayDate, opts = {}) {
  const adapter = createStorageAdapter(opts.storage);
  const state = buildState(createSampleAppointments(todayDate));
  const persisted = writeState(adapter, state);
  return {
    state,
    health: persisted ? HEALTH.SEEDED : HEALTH.MEMORY_ONLY,
    notice: persisted
      ? null
      : "Browser storage is unavailable, so this session runs in memory only.",
  };
}

function sanitizeAppointment(raw) {
  if (!isPlainObject(raw)) return null;
  if (hasForbiddenKey(raw)) return null;

  const clean = {};
  for (const key of APPOINTMENT_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    clean[key] = typeof value === "string" ? stripControlChars(value) : value;
  }

  if (typeof clean.id !== "string" || clean.id.trim() === "") return null;
  clean.id = clean.id.trim();

  for (const field of STRING_FIELDS) {
    if (typeof clean[field] !== "string") return null;
  }
  if (!Number.isInteger(clean.startMin)) return null;
  if (!Number.isInteger(clean.vehicleYear)) return null;
  // `durationMin` and `priceUsd` are optional on import: Catalog re-derives
  // them for live records, while completed visits keep whatever was recorded.
  // Recorded values must stay physically meaningful: a visit cannot take zero
  // or negative minutes, and a price cannot be negative.
  if (clean.durationMin !== undefined && (!Number.isInteger(clean.durationMin) || clean.durationMin <= 0)) {
    return null;
  }
  if (clean.priceUsd !== undefined && (typeof clean.priceUsd !== "number" || !Number.isFinite(clean.priceUsd) || clean.priceUsd < 0)) {
    return null;
  }
  if (!ALL_STATUSES.includes(clean.status)) return null;

  return clean;
}

/**
 * Validate a sanitized appointment against Catalog references and the
 * operating window. Historical `completed` visits keep their recorded
 * duration and price; live records are re-derived from Catalog.
 */
function validateSanitizedAppointment(record, index) {
  const label = `Appointment ${index + 1} (${record.id})`;
  const service = getServiceById(record.serviceId);
  if (!service) return { ok: false, error: `${label}: unknown service package "${record.serviceId}".` };
  if (!getValidBayIds().includes(record.bayId)) {
    return { ok: false, error: `${label}: unknown service bay "${record.bayId}".` };
  }

  const { openMin, closeMin, incrementMin } = getShopHours();
  if (record.startMin < openMin || record.startMin % incrementMin !== 0) {
    return { ok: false, error: `${label}: start time is outside the ${openMin}-${closeMin} window.` };
  }

  const isHistorical = record.status === "completed";
  const durationMin = isHistorical && Number.isInteger(record.durationMin) ? record.durationMin : service.durationMin;
  const priceUsd = isHistorical && Number.isFinite(record.priceUsd) ? record.priceUsd : service.priceUsd;
  if (record.startMin + durationMin > closeMin) {
    return { ok: false, error: `${label}: service runs past closing time.` };
  }

  const probe = {
    id: record.id,
    date: record.date,
    bayId: record.bayId,
    serviceId: record.serviceId,
    startMin: record.startMin,
    customerName: record.customerName,
    customerPhone: record.customerPhone,
    vehicleYear: record.vehicleYear,
    vehicleMake: record.vehicleMake,
    vehicleModel: record.vehicleModel,
    licensePlate: record.licensePlate,
    notes: record.notes,
    status: record.status,
  };
  const validation = validateAppointmentInput(probe);
  if (!validation.ok) return { ok: false, error: `${label}: ${validation.error}` };

  return {
    ok: true,
    value: {
      ...probe,
      durationMin,
      priceUsd,
      createdAt: record.createdAt || `${record.date}T00:00:00.000Z`,
      updatedAt: record.updatedAt || record.createdAt || `${record.date}T00:00:00.000Z`,
    },
  };
}

function serializeState(state) {
  return JSON.stringify({ version: SCHEMA_VERSION, appointments: state.appointments }, null, 2);
}

function writeState(adapter, state) {
  return adapter.setItem(STORAGE_KEY, serializeState(state));
}

/**
 * Defensive startup load: seed cleanly when absent, recover cleanly when
 * corrupted, and never throw.
 */
export function loadState(todayDate, opts = {}) {
  const adapter = createStorageAdapter(opts.storage);
  const raw = adapter.getItem(STORAGE_KEY);

  if (raw === null || raw === undefined || raw === "") {
    const appointments = createSampleAppointments(todayDate);
    const state = buildState(appointments);
    const persisted = writeState(adapter, state);
    return {
      state,
      health: persisted ? HEALTH.SEEDED : HEALTH.MEMORY_ONLY,
      notice: persisted
        ? null
        : "Browser storage is unavailable, so this session runs in memory only.",
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  if (!isPlainObject(parsed) || hasForbiddenKey(parsed) || parsed.version !== SCHEMA_VERSION) {
    const appointments = createSampleAppointments(todayDate);
    const state = buildState(appointments);
    writeState(adapter, state);
    return {
      state,
      health: HEALTH.RECOVERED,
      notice: "Saved schedule data was unreadable, so a fresh sample shop day was restored.",
    };
  }

  if (!Array.isArray(parsed.appointments) || parsed.appointments.length > MAX_APPOINTMENTS) {
    const appointments = createSampleAppointments(todayDate);
    const state = buildState(appointments);
    writeState(adapter, state);
    return {
      state,
      health: HEALTH.RECOVERED,
      notice: "Saved schedule data was unreadable, so a fresh sample shop day was restored.",
    };
  }

  const appointments = [];
  const seenIds = new Set();
  let snapshotValid = true;

  for (let index = 0; index < parsed.appointments.length; index++) {
    const clean = sanitizeAppointment(parsed.appointments[index]);
    if (!clean) {
      snapshotValid = false;
      break;
    }
    if (seenIds.has(clean.id)) {
      snapshotValid = false;
      break;
    }
    seenIds.add(clean.id);

    const validated = validateSanitizedAppointment(clean, index);
    if (!validated.ok) {
      snapshotValid = false;
      break;
    }
    appointments.push(validated.value);
  }

  // Any unreadable, reference-invalid, or duplicate record makes the whole
  // snapshot untrustworthy, so recovery replaces it atomically rather than
  // leaving a half-sanitized floor board behind.
  if (!snapshotValid) {
    const state = buildState(createSampleAppointments(todayDate));
    writeState(adapter, state);
    return {
      state,
      health: HEALTH.RECOVERED,
      notice: "Saved schedule data was unreadable, so a fresh sample shop day was restored.",
    };
  }

  const invariants = validateScheduleInvariants(appointments);
  if (!invariants.valid) {
    const state = buildState(createSampleAppointments(todayDate));
    writeState(adapter, state);
    return {
      state,
      health: HEALTH.RECOVERED,
      notice: "Saved schedule contained conflicting bay bookings, so a fresh sample shop day was restored.",
    };
  }

  return { state: buildState(appointments), health: HEALTH.AVAILABLE, notice: null };
}

/** Persist a state snapshot; reports memory-only degradation instead of throwing. */
export function saveState(state, opts = {}) {
  const appointments = Array.isArray(state?.appointments) ? state.appointments : [];
  if (appointments.length > MAX_APPOINTMENTS) {
    return {
      ok: false,
      rejected: true,
      health: null,
      notice: `Schedule is capped at ${MAX_APPOINTMENTS} appointments; the change was not saved.`,
    };
  }
  const adapter = createStorageAdapter(opts.storage);
  const persisted = writeState(adapter, state);
  return {
    ok: persisted,
    health: persisted ? HEALTH.AVAILABLE : HEALTH.MEMORY_ONLY,
    notice: persisted
      ? null
      : "Browser storage rejected the write, so changes stay in memory for this session.",
  };
}

/** Persist only the appointment collection of a state snapshot. */
export function saveAppointments(state, appointments, opts = {}) {
  const next = { version: SCHEMA_VERSION, appointments: Array.isArray(appointments) ? appointments : [] };
  const result = saveState(next, opts);
  return { ...result, state: next };
}

/** Pretty-printed v1 JSON export. */
export function exportStateJson(state) {
  return serializeState({
    version: SCHEMA_VERSION,
    appointments: Array.isArray(state?.appointments) ? state.appointments : [],
  });
}

/**
 * Validate an untrusted backup payload under a 64 KB UTF-8 cap, prototype-key
 * rejection, allow-listed field extraction, Catalog reference checks, and
 * Scheduler schedule invariants. Existing state is never touched on failure.
 */
export function importStateJson(rawJson, opts = {}) {
  const adapter = createStorageAdapter(opts.storage);

  if (typeof rawJson !== "string") {
    return { ok: false, error: "Backup file must be a JSON text file." };
  }

  const encoder = new TextEncoder();
  const byteLength = encoder.encode(rawJson).length;
  if (byteLength > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Backup file is ${byteLength.toLocaleString("en-US")} bytes; the limit is ${MAX_IMPORT_BYTES.toLocaleString("en-US")} bytes.`,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "Backup file is not valid JSON." };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "Backup file must contain a single JSON object." };
  }
  if (hasForbiddenKey(parsed)) {
    return { ok: false, error: "Backup file contains a forbidden key and was rejected." };
  }
  if (parsed.version !== SCHEMA_VERSION) {
    return { ok: false, error: `Backup file schema version must be ${SCHEMA_VERSION}.` };
  }
  if (!Array.isArray(parsed.appointments)) {
    return { ok: false, error: "Backup file is missing an appointments array." };
  }
  if (parsed.appointments.length > MAX_APPOINTMENTS) {
    return {
      ok: false,
      error: `Backup file holds ${parsed.appointments.length} appointments; the limit is ${MAX_APPOINTMENTS}.`,
    };
  }

  const appointments = [];
  const seenIds = new Set();
  const warnings = [];

  for (let index = 0; index < parsed.appointments.length; index++) {
    const rawRecord = parsed.appointments[index];
    if (!isPlainObject(rawRecord)) {
      return { ok: false, error: `Appointment ${index + 1} is not an object.` };
    }
    if (hasForbiddenKey(rawRecord)) {
      return { ok: false, error: `Appointment ${index + 1} contains a forbidden key and was rejected.` };
    }

    const clean = sanitizeAppointment(rawRecord);
    if (!clean) {
      return { ok: false, error: `Appointment ${index + 1} is missing required fields.` };
    }
    if (seenIds.has(clean.id)) {
      return { ok: false, error: `Appointment ${index + 1} duplicates the id "${clean.id}".` };
    }
    seenIds.add(clean.id);

    const validated = validateSanitizedAppointment(clean, index);
    if (!validated.ok) return { ok: false, error: validated.error };
    appointments.push(validated.value);
  }

  const invariants = validateScheduleInvariants(appointments);
  if (!invariants.valid) {
    return {
      ok: false,
      error: `Backup schedule is not conflict-free: ${invariants.errors[0]}`,
    };
  }

  const state = buildState(appointments);
  const persisted = writeState(adapter, state);
  if (!persisted) {
    warnings.push("Browser storage rejected the write, so the imported schedule stays in memory only.");
  }

  return { ok: true, state, warnings, health: persisted ? HEALTH.AVAILABLE : HEALTH.MEMORY_ONLY };
}

/**
 * Reset to a fresh sample shop day, but only when `confirmed === true` is
 * supplied explicitly.
 */
export function resetState(todayDate, opts = {}) {
  const adapter = createStorageAdapter(opts.storage);
  const currentState = opts.currentState || null;

  if (opts.confirmed !== true) {
    return { reset: false, state: currentState, health: null, notice: null };
  }

  const state = buildState(createSampleAppointments(todayDate));
  const persisted = writeState(adapter, state);
  return {
    reset: true,
    state,
    health: persisted ? HEALTH.AVAILABLE : HEALTH.MEMORY_ONLY,
    notice: persisted
      ? "Schedule reset to a fresh sample shop day."
      : "Schedule reset in memory only; browser storage is unavailable.",
  };
}