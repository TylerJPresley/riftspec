import {
  createSampleAppointments,
  formatTime24,
  getServiceById,
  getShopHours,
} from "./catalog.mjs";
import {
  validateAppointmentInput,
  validateScheduleInvariants,
} from "./scheduler.mjs";

export const STORAGE_KEY = "quickbay-admin:v1";
export const SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 65536;
export const MAX_APPOINTMENTS = 250;
export const FORBIDDEN_KEYS = Object.freeze([
  "__proto__",
  "constructor",
  "prototype",
]);

const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_KEYS);
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const ALLOWED_APPOINTMENT_KEYS = Object.freeze([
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

const UTF8_ENCODER = new TextEncoder();

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stripControlChars(value) {
  return typeof value === "string" ? value.replace(CONTROL_CHAR_RE, "") : value;
}

function findForbiddenOwnKey(value, seen = new Set()) {
  if (!value || typeof value !== "object") {
    return null;
  }
  if (seen.has(value)) {
    return null;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenOwnKey(item, seen);
      if (hit) return hit;
    }
    return null;
  }

  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEY_SET.has(key)) {
      return key;
    }
    const hit = findForbiddenOwnKey(value[key], seen);
    if (hit) return hit;
  }
  return null;
}

function resolveStorage(opts) {
  if (opts && Object.hasOwn(opts, "storage")) {
    return opts.storage ?? null;
  }
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizeAppointmentRecord(raw, index, seenIds, warnings) {
  if (!isPlainObject(raw)) {
    return { ok: false, error: `Appointment at index ${index} must be an object.` };
  }

  // Extract allow-listed keys into a null-prototype staging object
  const staging = Object.create(null);
  for (const key of ALLOWED_APPOINTMENT_KEYS) {
    if (Object.hasOwn(raw, key)) {
      const val = raw[key];
      staging[key] = typeof val === "string" ? stripControlChars(val) : val;
    }
  }

  const id = typeof staging.id === "string" ? staging.id.trim() : "";
  if (id.length < 1 || id.length > 64) {
    return {
      ok: false,
      error: `Appointment at index ${index} has a missing or invalid id.`,
    };
  }
  if (seenIds.has(id)) {
    return {
      ok: false,
      error: `Duplicate appointment id "${id}" found in payload.`,
    };
  }
  seenIds.add(id);

  const validation = validateAppointmentInput(staging);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] ?? "Invalid appointment record.";
    return {
      ok: false,
      error: `Appointment "${id}": ${firstError}`,
    };
  }

  const sanitized = validation.sanitized;
  const service = getServiceById(sanitized.serviceId);
  const { closeMin } = getShopHours();

  let durationMin = service.durationMin;
  if (staging.durationMin !== undefined && staging.durationMin !== null) {
    if (
      !Number.isInteger(staging.durationMin) ||
      staging.durationMin <= 0 ||
      sanitized.startMin + staging.durationMin > closeMin
    ) {
      return {
        ok: false,
        error: `Appointment "${id}" has an invalid or out-of-window durationMin.`,
      };
    }
    if (staging.durationMin !== service.durationMin) {
      if (sanitized.status === "completed") {
        durationMin = staging.durationMin;
      } else {
        warnings.push(`Normalized durationMin for "${id}" to catalog value (${service.durationMin}m).`);
        durationMin = service.durationMin;
      }
    }
  } else if (sanitized.status !== "completed") {
    warnings.push(`Filled missing durationMin for "${id}" from catalog (${service.durationMin}m).`);
  }

  let priceUsd = service.priceUsd;
  if (staging.priceUsd !== undefined && staging.priceUsd !== null) {
    if (
      typeof staging.priceUsd !== "number" ||
      !Number.isFinite(staging.priceUsd) ||
      staging.priceUsd < 0 ||
      staging.priceUsd > 100000
    ) {
      return {
        ok: false,
        error: `Appointment "${id}" has an invalid priceUsd.`,
      };
    }
    if (sanitized.status === "completed") {
      priceUsd = staging.priceUsd;
    } else if (staging.priceUsd !== service.priceUsd) {
      warnings.push(`Normalized priceUsd for "${id}" to catalog value ($${service.priceUsd}).`);
      priceUsd = service.priceUsd;
    }
  } else if (sanitized.status !== "completed") {
    warnings.push(`Filled missing priceUsd for "${id}" from catalog ($${service.priceUsd}).`);
  }

  const defaultTs = `${sanitized.date}T${formatTime24(sanitized.startMin)}:00Z`;
  const createdAt =
    typeof staging.createdAt === "string" && staging.createdAt.trim().length > 0
      ? staging.createdAt.trim().slice(0, 40)
      : defaultTs;
  const updatedAt =
    typeof staging.updatedAt === "string" && staging.updatedAt.trim().length > 0
      ? staging.updatedAt.trim().slice(0, 40)
      : defaultTs;

  return {
    ok: true,
    appointment: {
      id,
      date: sanitized.date,
      bayId: sanitized.bayId,
      serviceId: sanitized.serviceId,
      startMin: sanitized.startMin,
      durationMin,
      priceUsd,
      status: sanitized.status,
      customerName: sanitized.customerName,
      customerPhone: sanitized.customerPhone,
      vehicleYear: sanitized.vehicleYear,
      vehicleMake: sanitized.vehicleMake,
      vehicleModel: sanitized.vehicleModel,
      licensePlate: sanitized.licensePlate,
      notes: sanitized.notes,
      createdAt,
      updatedAt,
    },
  };
}

function parseAndValidateJson(rawJson, { enforceByteCap = true } = {}) {
  if (typeof rawJson !== "string") {
    return { ok: false, error: "Backup payload must be a JSON string." };
  }

  if (enforceByteCap) {
    const byteLength = UTF8_ENCODER.encode(rawJson).length;
    if (byteLength > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        error: `Backup payload exceeds the 64 KB (${MAX_IMPORT_BYTES} bytes) import limit.`,
      };
    }
  }

  let forbiddenKey = null;
  let parsed;
  try {
    parsed = JSON.parse(rawJson, (key, value) => {
      if (FORBIDDEN_KEY_SET.has(key)) {
        forbiddenKey = key;
      }
      return value;
    });
  } catch {
    return { ok: false, error: "Backup payload is not valid JSON." };
  }

  if (!forbiddenKey) {
    forbiddenKey = findForbiddenOwnKey(parsed);
  }
  if (forbiddenKey) {
    return {
      ok: false,
      error: `Rejected backup payload containing forbidden key "${forbiddenKey}".`,
    };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "Backup root must be a JSON object." };
  }

  if (parsed.version !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version (expected ${SCHEMA_VERSION}).`,
    };
  }

  if (!Array.isArray(parsed.appointments)) {
    return { ok: false, error: "Backup payload must include an appointments array." };
  }

  if (parsed.appointments.length > MAX_APPOINTMENTS) {
    return {
      ok: false,
      error: `Backup exceeds the maximum of ${MAX_APPOINTMENTS} appointments.`,
    };
  }

  const seenIds = new Set();
  const warnings = [];
  const appointments = [];

  for (let i = 0; i < parsed.appointments.length; i += 1) {
    const res = sanitizeAppointmentRecord(parsed.appointments[i], i, seenIds, warnings);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    appointments.push(res.appointment);
  }

  const invariants = validateScheduleInvariants(appointments);
  if (!invariants.valid) {
    return {
      ok: false,
      error: `Backup violates schedule invariants: ${invariants.errors[0]}`,
    };
  }

  return {
    ok: true,
    state: {
      version: SCHEMA_VERSION,
      appointments,
    },
    warnings,
  };
}

function buildPersistableState(state) {
  const appointments = Array.isArray(state?.appointments) ? state.appointments : [];
  const cleanAppointments = appointments.map((apt) => {
    const clean = {};
    for (const key of ALLOWED_APPOINTMENT_KEYS) {
      if (apt && Object.hasOwn(apt, key)) {
        clean[key] = apt[key];
      }
    }
    return clean;
  });
  return {
    version: SCHEMA_VERSION,
    appointments: cleanAppointments,
  };
}

export function createInitialState(todayDate) {
  return {
    version: SCHEMA_VERSION,
    appointments: createSampleAppointments(todayDate),
  };
}

export function saveState(state, opts = {}) {
  const storage = resolveStorage(opts);
  if (!storage || typeof storage.setItem !== "function") {
    return {
      ok: false,
      health: "memory-only",
      notice: "Browser storage is unavailable. Changes are kept in memory for this session.",
    };
  }

  const payload = buildPersistableState(state);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return {
      ok: true,
      health: "available",
      notice: null,
    };
  } catch {
    return {
      ok: false,
      health: "memory-only",
      notice: "Could not write to browser storage (private mode or quota full). Operating in memory-only mode.",
    };
  }
}

export function saveAppointments(state, appointments, opts = {}) {
  const nextState = {
    version: SCHEMA_VERSION,
    appointments: Array.isArray(appointments) ? appointments : [],
  };
  const saved = saveState(nextState, opts);
  return {
    state: nextState,
    ok: saved.ok,
    health: saved.health,
    notice: saved.notice,
  };
}

export function loadState(todayDate, opts = {}) {
  const storage = resolveStorage(opts);
  if (!storage || typeof storage.getItem !== "function") {
    return {
      state: createInitialState(todayDate),
      health: "memory-only",
      notice: "Browser storage is unavailable. Loaded a fresh sample shop day in memory-only mode.",
    };
  }

  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return {
      state: createInitialState(todayDate),
      health: "memory-only",
      notice: "Browser storage blocked reads (private mode or security policy). Operating in memory-only mode.",
    };
  }

  if (raw === null || raw === undefined) {
    const initial = createInitialState(todayDate);
    const saved = saveState(initial, { storage });
    if (!saved.ok) {
      return {
        state: initial,
        health: "memory-only",
        notice: saved.notice,
      };
    }
    return {
      state: initial,
      health: "seeded",
      notice: null,
    };
  }

  const validated = parseAndValidateJson(raw, { enforceByteCap: false });
  if (validated.ok) {
    return {
      state: validated.state,
      health: "available",
      notice: null,
    };
  }

  const recovered = createInitialState(todayDate);
  const saved = saveState(recovered, { storage });
  if (!saved.ok) {
    return {
      state: recovered,
      health: "memory-only",
      notice: "Saved schedule data was unreadable and browser storage could not be written. Operating in memory-only mode.",
    };
  }
  return {
    state: recovered,
    health: "recovered",
    notice: "Saved schedule data was corrupted and has been restored to a fresh sample shop day.",
  };
}

export function exportStateJson(state) {
  const payload = buildPersistableState(state);
  return JSON.stringify(payload, null, 2);
}

export function importStateJson(rawJson, opts = {}) {
  const validated = parseAndValidateJson(rawJson, { enforceByteCap: true });
  if (!validated.ok) {
    return {
      ok: false,
      error: validated.error,
    };
  }

  if (opts.persist === false) {
    return {
      ok: true,
      state: validated.state,
      warnings: validated.warnings,
      health: "available",
      notice: null,
    };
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

export function resetState(todayDate, opts = {}) {
  const { confirmed = false, currentState = null } = opts ?? {};
  if (confirmed !== true) {
    return {
      reset: false,
      state: currentState,
    };
  }

  const freshState = createInitialState(todayDate);
  const saved = saveState(freshState, opts);
  return {
    reset: true,
    state: freshState,
    health: saved.health,
    notice: saved.notice,
  };
}
