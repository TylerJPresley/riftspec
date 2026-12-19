/**
 * QuickBay Auto Service — Storage (Seam S3)
 * Browser-local versioned persistence under "quickbay-admin:v1",
 * read-only "riftspec-v3-theme" fallback, prototype-pollution-safe JSON backup
 * codec capped at 64 KB UTF-8, private-mode/quota resilience, and confirmed reset.
 */

import {
  getLocalIsoDate,
  parseIsoDate,
  getServiceById,
  createSampleAppointments,
} from "./catalog.mjs";
import {
  validateAppointmentInput,
  validateScheduleInvariants,
} from "./scheduler.mjs";

export const STORAGE_KEY = "quickbay-admin:v1";
export const HOST_THEME_KEY = "riftspec-v3-theme";
export const SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 65536;
export const MAX_APPOINTMENTS = 250;
export const ALLOWED_THEMES = Object.freeze(["dark", "light"]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const TEXT_ENCODER = new TextEncoder();

class ForbiddenKeyError extends Error {
  constructor(key) {
    super(`Rejected forbidden prototype key "${key}" in JSON payload.`);
    this.name = "ForbiddenKeyError";
  }
}

function stripControlChars(value) {
  if (typeof value !== "string") return value;
  return value.replace(CONTROL_CHARS_RE, "");
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertNoForbiddenKeys(value) {
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoForbiddenKeys(value[i]);
    }
    return;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new ForbiddenKeyError(key);
    }
    assertNoForbiddenKeys(value[key]);
  }
}

function normalizeThemeValue(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "dark" || trimmed === "obsidian-dark") return "dark";
  if (trimmed === "light" || trimmed === "obsidian-light") return "light";
  return null;
}

function resolveStorage(opts) {
  if (opts && Object.hasOwn(opts, "storage")) {
    return opts.storage ?? null;
  }
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveTodayAndOpts(firstArg, secondArg) {
  if (firstArg !== null && typeof firstArg === "object") {
    const { todayDate, ...rest } = firstArg;
    return {
      todayDate: todayDate === undefined ? getLocalIsoDate(new Date()) : todayDate,
      opts: rest,
    };
  }
  return {
    todayDate: firstArg === undefined ? getLocalIsoDate(new Date()) : firstArg,
    opts: secondArg && typeof secondArg === "object" ? secondArg : {},
  };
}

function readHostTheme(storage) {
  if (!storage || typeof storage.getItem !== "function") return null;
  try {
    const raw = storage.getItem(HOST_THEME_KEY);
    return normalizeThemeValue(raw);
  } catch {
    return null;
  }
}

function parseJsonSafely(rawJson, { enforceByteCap = true } = {}) {
  if (typeof rawJson !== "string") {
    return { ok: false, error: "Backup payload must be a JSON string." };
  }
  if (enforceByteCap) {
    const byteLength = TEXT_ENCODER.encode(rawJson).length;
    if (byteLength > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        error: `Backup payload exceeds maximum size of 64 KB (${MAX_IMPORT_BYTES} bytes; received ${byteLength} bytes).`,
      };
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson, (key, value) => {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new ForbiddenKeyError(key);
      }
      return value;
    });
    assertNoForbiddenKeys(parsed);
  } catch (err) {
    if (err instanceof ForbiddenKeyError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: "Backup payload is not valid JSON." };
  }

  return { ok: true, data: parsed };
}

function sanitizeAppointmentRecord(raw, index, fallbackStamp) {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `Appointment at index ${index} must be a plain object.` };
  }

  const rawId = typeof raw.id === "string" ? stripControlChars(raw.id).trim() : "";
  if (rawId.length < 1 || rawId.length > 64) {
    return { ok: false, error: `Appointment at index ${index} requires a non-blank id (1 to 64 chars).` };
  }

  const serviceId = typeof raw.serviceId === "string" ? stripControlChars(raw.serviceId).trim() : "";
  const service = getServiceById(serviceId);
  if (!service) {
    return { ok: false, error: `Appointment "${rawId}" references unknown service "${serviceId}".` };
  }

  const status = typeof raw.status === "string" ? stripControlChars(raw.status).trim() : "";

  const cleanedDraft = Object.assign(Object.create(null), {
    id: rawId,
    date: typeof raw.date === "string" ? stripControlChars(raw.date).trim() : raw.date,
    bayId: typeof raw.bayId === "string" ? stripControlChars(raw.bayId).trim() : raw.bayId,
    serviceId,
    startMin: raw.startMin,
    status,
    customerName: typeof raw.customerName === "string" ? stripControlChars(raw.customerName) : raw.customerName,
    customerPhone: typeof raw.customerPhone === "string" ? stripControlChars(raw.customerPhone) : raw.customerPhone,
    vehicleYear: raw.vehicleYear,
    vehicleMake: typeof raw.vehicleMake === "string" ? stripControlChars(raw.vehicleMake) : raw.vehicleMake,
    vehicleModel: typeof raw.vehicleModel === "string" ? stripControlChars(raw.vehicleModel) : raw.vehicleModel,
    licensePlate:
      raw.licensePlate === undefined || raw.licensePlate === null
        ? ""
        : typeof raw.licensePlate === "string"
          ? stripControlChars(raw.licensePlate)
          : raw.licensePlate,
    notes:
      raw.notes === undefined || raw.notes === null
        ? ""
        : typeof raw.notes === "string"
          ? stripControlChars(raw.notes)
          : raw.notes,
    priceUsd: raw.priceUsd,
  });

  if (
    raw.durationMin !== undefined &&
    (typeof raw.durationMin !== "number" || !Number.isFinite(raw.durationMin) || raw.durationMin <= 0)
  ) {
    return { ok: false, error: `Appointment "${rawId}" has an invalid durationMin.` };
  }

  if (
    raw.priceUsd !== undefined &&
    (typeof raw.priceUsd !== "number" || !Number.isFinite(raw.priceUsd) || raw.priceUsd < 0)
  ) {
    return { ok: false, error: `Appointment "${rawId}" has an invalid priceUsd.` };
  }

  const validation = validateAppointmentInput(cleanedDraft);
  if (!validation.valid) {
    return { ok: false, error: `Appointment "${rawId}": ${validation.errors[0]}` };
  }

  const normalized = validation.normalized;
  const createdAt =
    typeof raw.createdAt === "string" && stripControlChars(raw.createdAt).trim()
      ? stripControlChars(raw.createdAt).trim().slice(0, 64)
      : fallbackStamp;
  const updatedAt =
    typeof raw.updatedAt === "string" && stripControlChars(raw.updatedAt).trim()
      ? stripControlChars(raw.updatedAt).trim().slice(0, 64)
      : createdAt;

  // Build from null-prototype container then copy allow-listed own properties into a clean plain object
  const nullContainer = Object.assign(Object.create(null), {
    id: rawId,
    date: normalized.date,
    bayId: normalized.bayId,
    serviceId: normalized.serviceId,
    startMin: normalized.startMin,
    durationMin: service.durationMin,
    priceUsd:
      normalized.status === "completed" && typeof raw.priceUsd === "number"
        ? raw.priceUsd
        : service.priceUsd,
    status: normalized.status,
    customerName: normalized.customerName,
    customerPhone: normalized.customerPhone,
    vehicleYear: normalized.vehicleYear,
    vehicleMake: normalized.vehicleMake,
    vehicleModel: normalized.vehicleModel,
    licensePlate: normalized.licensePlate,
    notes: normalized.notes,
    createdAt,
    updatedAt,
  });

  const cleanPlain = {};
  for (const key of Object.keys(nullContainer)) {
    cleanPlain[key] = nullContainer[key];
  }
  return { ok: true, appointment: cleanPlain };
}

function validateAndSanitizeStateObject(parsed, todayDate) {
  if (!isPlainObject(parsed)) {
    return { ok: false, error: "Backup root must be a plain JSON object." };
  }

  if (parsed.version !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version "${String(parsed.version)}". Expected version ${SCHEMA_VERSION}.`,
    };
  }

  const warnings = [];
  let theme = "dark";
  if (parsed.theme === undefined) {
    warnings.push('Backup omitted "theme"; defaulted to "dark".');
  } else if (parsed.theme === "dark" || parsed.theme === "light") {
    theme = parsed.theme;
  } else {
    return {
      ok: false,
      error: `Invalid theme "${String(parsed.theme)}". Expected "dark" or "light".`,
    };
  }

  if (!Array.isArray(parsed.appointments)) {
    return { ok: false, error: 'Backup "appointments" must be an array.' };
  }

  if (parsed.appointments.length > MAX_APPOINTMENTS) {
    return {
      ok: false,
      error: `Backup contains ${parsed.appointments.length} appointments, exceeding the maximum of ${MAX_APPOINTMENTS}.`,
    };
  }

  const fallbackStamp = `${parseIsoDate(todayDate) ? todayDate : getLocalIsoDate(new Date())}T08:00:00.000Z`;
  const seenIds = new Set();
  const sanitized = [];

  for (let i = 0; i < parsed.appointments.length; i += 1) {
    const res = sanitizeAppointmentRecord(parsed.appointments[i], i, fallbackStamp);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    if (seenIds.has(res.appointment.id)) {
      return { ok: false, error: `Duplicate appointment id "${res.appointment.id}" in backup.` };
    }
    seenIds.add(res.appointment.id);
    sanitized.push(res.appointment);
  }

  const scheduleCheck = validateScheduleInvariants(sanitized);
  if (!scheduleCheck.valid) {
    return { ok: false, error: scheduleCheck.errors[0] };
  }

  return {
    ok: true,
    state: {
      version: SCHEMA_VERSION,
      theme,
      appointments: sanitized,
    },
    warnings,
  };
}

/**
 * Builds a fresh v1 initial state anchored to todayDate.
 */
export function createInitialState(firstArg, secondArg) {
  const { todayDate, opts } = resolveTodayAndOpts(firstArg, secondArg);
  const theme = opts.theme === "light" ? "light" : "dark";
  return {
    version: SCHEMA_VERSION,
    theme,
    appointments: createSampleAppointments(todayDate),
  };
}

/**
 * Saves state under STORAGE_KEY, catching SecurityError / QuotaExceededError into "memory-only".
 */
export function saveState(state, opts = {}) {
  const storage = resolveStorage(opts);
  const payload = {
    version: SCHEMA_VERSION,
    theme: state?.theme === "light" ? "light" : "dark",
    appointments: Array.isArray(state?.appointments) ? state.appointments : [],
  };

  if (!storage || typeof storage.setItem !== "function") {
    return {
      ok: false,
      health: "memory-only",
      state: payload,
      notice: "Browser storage is unavailable; changes will remain in memory for this session.",
    };
  }

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return {
      ok: true,
      health: "available",
      state: payload,
      notice: null,
    };
  } catch {
    return {
      ok: false,
      health: "memory-only",
      state: payload,
      notice: "Unable to persist changes to browser storage; running in memory-only mode for this session.",
    };
  }
}

/**
 * Loads persisted state or seeds/recovers cleanly anchored to todayDate.
 * Supports both loadState(todayDate, { storage }) and loadState({ storage, todayDate }).
 */
export function loadState(firstArg, secondArg) {
  const { todayDate, opts } = resolveTodayAndOpts(firstArg, secondArg);
  const storage = resolveStorage(opts);

  if (!storage || typeof storage.getItem !== "function") {
    const state = createInitialState(todayDate, { theme: "dark" });
    return {
      state,
      health: "memory-only",
      notice: "Browser storage is unavailable; running in memory-only mode for this session.",
    };
  }

  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    const state = createInitialState(todayDate, { theme: "dark" });
    return {
      state,
      health: "memory-only",
      notice: "Browser storage access was blocked; running in memory-only mode for this session.",
    };
  }

  if (raw === null || raw === undefined) {
    const initialTheme = readHostTheme(storage) ?? "dark";
    const state = createInitialState(todayDate, { theme: initialTheme });
    const saved = saveState(state, { storage });
    return {
      state,
      health: saved.ok ? "seeded" : "memory-only",
      notice: saved.ok ? null : saved.notice,
    };
  }

  const parsed = parseJsonSafely(raw, { enforceByteCap: false });
  if (parsed.ok) {
    const validated = validateAndSanitizeStateObject(parsed.data, todayDate);
    if (validated.ok) {
      return {
        state: validated.state,
        health: "available",
        notice: null,
      };
    }
  }

  // Corrupted or incompatible stored data — recover cleanly with a fresh sample shop day
  const fallbackTheme = readHostTheme(storage) ?? "dark";
  const recoveredState = createInitialState(todayDate, { theme: fallbackTheme });
  const saved = saveState(recoveredState, { storage });
  return {
    state: recoveredState,
    health: saved.ok ? "recovered" : "memory-only",
    notice: saved.ok
      ? "Stored schedule data was corrupted and has been restored to a fresh sample shop day."
      : "Stored schedule data was corrupted and storage is read-only; restored a sample shop day in memory.",
  };
}

/**
 * Updates theme preference ("dark" | "light") inside quickbay-admin:v1 without touching riftspec-v3-theme.
 */
export function setThemePreference(state, theme, opts = {}) {
  if (theme !== "dark" && theme !== "light") {
    throw new RangeError(`Theme must be "dark" or "light", received "${String(theme)}".`);
  }
  const nextState = {
    version: SCHEMA_VERSION,
    theme,
    appointments: Array.isArray(state?.appointments) ? [...state.appointments] : [],
  };
  return saveState(nextState, opts);
}

/**
 * Persists an updated appointment list while preserving theme preference.
 */
export function saveAppointments(state, appointments, opts = {}) {
  const nextState = {
    version: SCHEMA_VERSION,
    theme: state?.theme === "light" ? "light" : "dark",
    appointments: Array.isArray(appointments) ? [...appointments] : [],
  };
  return saveState(nextState, opts);
}

/**
 * Exports clean pretty-printed v1 JSON backup text.
 */
export function exportStateJson(state) {
  const payload = {
    version: SCHEMA_VERSION,
    theme: state?.theme === "light" ? "light" : "dark",
    appointments: Array.isArray(state?.appointments) ? state.appointments : [],
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and imports a backup JSON string atomically.
 * Checks 64 KB UTF-8 cap BEFORE JSON.parse, rejects prototype keys, strips control chars,
 * enforces Catalog references and Scheduler invariants, and leaves storage untouched on failure.
 */
export function importStateJson(rawJson, opts = {}) {
  const todayDate = opts?.todayDate ?? getLocalIsoDate(new Date());
  const parsed = parseJsonSafely(rawJson, { enforceByteCap: true });
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const validated = validateAndSanitizeStateObject(parsed.data, todayDate);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const saved = saveState(validated.state, opts);
  return {
    ok: true,
    state: validated.state,
    warnings: validated.warnings,
    health: saved.health,
    notice: saved.notice,
  };
}

/**
 * Resets schedule to a freshly generated Catalog sample day anchored to todayDate ONLY when confirmed === true.
 * Supports both resetState(todayDate, { confirmed, currentState, currentTheme, storage })
 * and resetState({ confirmed, currentState, currentTheme, storage, todayDate }).
 */
export function resetState(firstArg, secondArg) {
  const { todayDate, opts } = resolveTodayAndOpts(firstArg, secondArg);
  const currentState = opts.currentState ?? null;

  if (opts.confirmed !== true) {
    return {
      reset: false,
      state: currentState,
      health: null,
    };
  }

  const storage = resolveStorage(opts);
  const preservedTheme =
    normalizeThemeValue(opts.currentTheme) ??
    normalizeThemeValue(currentState?.theme) ??
    readHostTheme(storage) ??
    "dark";

  const nextState = createInitialState(todayDate, { theme: preservedTheme });
  const saved = saveState(nextState, { storage });
  return {
    reset: true,
    state: nextState,
    health: saved.health,
    notice: saved.notice,
  };
}
