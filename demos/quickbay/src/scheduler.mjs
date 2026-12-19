/**
 * QuickBay Auto Service — Scheduler (Seam S2)
 * Deterministic appointment validation, half-open bay overlap detection,
 * single-vehicle in-bay occupancy enforcement, next-open-slot search,
 * 7-status lifecycle state machine, daily KPIs, queue filtering, and history.
 */

import {
  BAYS,
  SHOP_HOURS,
  ACTIVE_STATUSES,
  TERMINAL_STATUSES,
  ALL_STATUSES,
  getBays,
  getBayById,
  getServiceById,
  getValidStartTimes,
  parseIsoDate,
  shiftIsoDate,
  formatMinutes,
} from "./catalog.mjs";

export { ACTIVE_STATUSES, TERMINAL_STATUSES, ALL_STATUSES };

const ACTIVE_STATUS_SET = new Set(ACTIVE_STATUSES);
const ALL_STATUS_SET = new Set(ALL_STATUSES);

export const ALLOWED_TRANSITIONS = Object.freeze({
  scheduled: Object.freeze(["checked-in", "no-show", "cancelled"]),
  "checked-in": Object.freeze(["in-bay", "scheduled", "no-show", "cancelled"]),
  "in-bay": Object.freeze(["ready", "checked-in", "cancelled"]),
  ready: Object.freeze(["completed", "in-bay"]),
  completed: Object.freeze([]),
  "no-show": Object.freeze([]),
  cancelled: Object.freeze([]),
});

const PRIMARY_NEXT_STATUS = Object.freeze({
  scheduled: "checked-in",
  "checked-in": "in-bay",
  "in-bay": "ready",
  ready: "completed",
  completed: null,
  "no-show": null,
  cancelled: null,
});

const PHONE_CHAR_RE = /^[0-9+().\-\s]+$/;

function normalizePlate(plate) {
  return String(plate ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
}

function normalizePhoneDigits(phone) {
  return String(phone ?? "").replace(/\D+/g, "");
}

function normalizeName(name) {
  return String(name ?? "").trim().toLowerCase();
}

function defaultIdGenerator() {
  return `apt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function compareAppointmentsChronological(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.startMin !== b.startMin) return a.startMin - b.startMin;
  if (a.bayId !== b.bayId) return a.bayId < b.bayId ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function compareAppointmentsNewestFirst(a, b) {
  if (a.date !== b.date) return a.date > b.date ? -1 : 1;
  if (a.startMin !== b.startMin) return b.startMin - a.startMin;
  if (a.id !== b.id) return a.id > b.id ? -1 : 1;
  return 0;
}

function formatVehicleLabel(apt) {
  const parts = [apt.vehicleYear, apt.vehicleMake, apt.vehicleModel].filter(
    (v) => v !== undefined && v !== null && String(v).trim() !== "",
  );
  const base = parts.join(" ");
  const plate = typeof apt.licensePlate === "string" ? apt.licensePlate.trim() : "";
  return plate ? `${base} (${plate})` : base;
}

export function getAllowedTransitions(status) {
  if (typeof status !== "string" || !Object.hasOwn(ALLOWED_TRANSITIONS, status)) {
    return Object.freeze([]);
  }
  return ALLOWED_TRANSITIONS[status];
}

export function canTransitionStatus(fromStatus, toStatus) {
  if (typeof fromStatus !== "string" || typeof toStatus !== "string") {
    return false;
  }
  return getAllowedTransitions(fromStatus).includes(toStatus);
}

export function getNextPrimaryStatus(status) {
  if (typeof status !== "string" || !Object.hasOwn(PRIMARY_NEXT_STATUS, status)) {
    return null;
  }
  return PRIMARY_NEXT_STATUS[status];
}

/**
 * Validates booking draft fields against Catalog references and operating-window bounds.
 */
export function validateAppointmentInput(draft) {
  if (draft === null || typeof draft !== "object" || Array.isArray(draft)) {
    return { valid: false, errors: ["Appointment draft must be an object."], normalized: null };
  }

  const errors = [];

  const date = typeof draft.date === "string" ? draft.date.trim() : "";
  if (!parseIsoDate(date)) {
    errors.push("Date must be a valid YYYY-MM-DD calendar date.");
  }

  const bayId = typeof draft.bayId === "string" ? draft.bayId.trim() : "";
  const bay = getBayById(bayId);
  if (!bay) {
    errors.push("Select a valid service bay (bay-1, bay-2, or bay-3).");
  }

  const serviceId = typeof draft.serviceId === "string" ? draft.serviceId.trim() : "";
  const service = getServiceById(serviceId);
  if (!service) {
    errors.push("Select a valid service package.");
  }

  const startMin = typeof draft.startMin === "number" ? draft.startMin : Number(draft.startMin);
  if (!Number.isInteger(startMin)) {
    errors.push("Start time must be a valid integer minute offset.");
  } else if (service) {
    if (startMin < SHOP_HOURS.openMin || startMin + service.durationMin > SHOP_HOURS.closeMin) {
      errors.push(
        `Appointment must fit within operating hours (${SHOP_HOURS.openLabel}–${SHOP_HOURS.closeLabel}).`,
      );
    } else if (startMin % SHOP_HOURS.incrementMin !== 0) {
      errors.push(`Start time must be on a ${SHOP_HOURS.incrementMin}-minute increment.`);
    }
  }

  const status = draft.status === undefined ? "scheduled" : String(draft.status).trim();
  if (!ALL_STATUS_SET.has(status)) {
    errors.push(`Invalid appointment status "${status}".`);
  }

  const customerName = typeof draft.customerName === "string" ? draft.customerName.trim() : "";
  if (customerName.length < 1 || customerName.length > 80) {
    errors.push("Customer name is required (1 to 80 characters).");
  }

  const customerPhone = typeof draft.customerPhone === "string" ? draft.customerPhone.trim() : "";
  const phoneDigits = normalizePhoneDigits(customerPhone);
  if (
    customerPhone.length < 7 ||
    customerPhone.length > 20 ||
    !PHONE_CHAR_RE.test(customerPhone) ||
    phoneDigits.length < 7
  ) {
    errors.push("Customer phone must be 7 to 20 characters with at least 7 digits.");
  }

  const rawYear = draft.vehicleYear;
  const parsedYear =
    typeof rawYear === "number"
      ? rawYear
      : typeof rawYear === "string" && /^\d{4}$/.test(rawYear.trim())
        ? Number(rawYear.trim())
        : Number.NaN;
  if (!Number.isInteger(parsedYear) || parsedYear < 1950 || parsedYear > 2035) {
    errors.push("Vehicle year must be an integer between 1950 and 2035.");
  }

  const vehicleMake = typeof draft.vehicleMake === "string" ? draft.vehicleMake.trim() : "";
  if (vehicleMake.length < 1 || vehicleMake.length > 40) {
    errors.push("Vehicle make is required (1 to 40 characters).");
  }

  const vehicleModel = typeof draft.vehicleModel === "string" ? draft.vehicleModel.trim() : "";
  if (vehicleModel.length < 1 || vehicleModel.length > 40) {
    errors.push("Vehicle model is required (1 to 40 characters).");
  }

  const licensePlate =
    draft.licensePlate === undefined || draft.licensePlate === null
      ? ""
      : typeof draft.licensePlate === "string"
        ? draft.licensePlate.trim()
        : null;
  if (licensePlate === null || licensePlate.length > 16) {
    errors.push("License plate must be at most 16 characters.");
  }

  const notes =
    draft.notes === undefined || draft.notes === null
      ? ""
      : typeof draft.notes === "string"
        ? draft.notes.trim()
        : null;
  if (notes === null || notes.length > 280) {
    errors.push("Notes must be at most 280 characters.");
  }

  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  const priceUsd =
    status === "completed" &&
    typeof draft.priceUsd === "number" &&
    Number.isFinite(draft.priceUsd) &&
    draft.priceUsd >= 0
      ? draft.priceUsd
      : service.priceUsd;

  return {
    valid: true,
    errors: [],
    normalized: {
      ...(typeof draft.id === "string" && draft.id.trim() ? { id: draft.id.trim() } : {}),
      date,
      bayId,
      serviceId,
      startMin,
      durationMin: service.durationMin,
      priceUsd,
      status,
      customerName,
      customerPhone,
      vehicleYear: parsedYear,
      vehicleMake,
      vehicleModel,
      licensePlate,
      notes,
    },
  };
}

/**
 * Checks operating window, 15-min increment, half-open [startMin, endMin) active bay overlaps,
 * and single-vehicle in-bay occupancy.
 */
export function detectBayConflict(appointments, candidate, opts = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  if (candidate === null || typeof candidate !== "object") {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      conflict: null,
      message: "Booking candidate must be an object.",
    };
  }

  const excludeId = opts.excludeId ?? candidate.id ?? null;
  const date = typeof candidate.date === "string" ? candidate.date.trim() : "";
  const bay = getBayById(candidate.bayId);

  let durationMin = null;
  if (candidate.serviceId !== undefined && candidate.serviceId !== null) {
    const svc = getServiceById(candidate.serviceId);
    if (!svc) {
      return {
        hasConflict: true,
        reason: "invalid-input",
        conflicts: [],
        conflict: null,
        message: `Unknown service package "${String(candidate.serviceId)}".`,
      };
    }
    durationMin = svc.durationMin;
  } else if (
    typeof candidate.durationMin === "number" &&
    Number.isFinite(candidate.durationMin) &&
    candidate.durationMin > 0
  ) {
    durationMin = candidate.durationMin;
  }

  const startMin = candidate.startMin;
  if (!parseIsoDate(date) || !bay || durationMin === null || !Number.isInteger(startMin)) {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      conflict: null,
      message: "Booking candidate requires a valid date, bay, duration, and integer start time.",
    };
  }

  const candEnd = startMin + durationMin;
  if (startMin < SHOP_HOURS.openMin || candEnd > SHOP_HOURS.closeMin) {
    return {
      hasConflict: true,
      reason: "out-of-hours",
      conflicts: [],
      conflict: null,
      message: `Selected time (${formatMinutes(Math.max(0, Math.min(1439, startMin)))}) falls outside shop hours (${SHOP_HOURS.openLabel}–${SHOP_HOURS.closeLabel}).`,
    };
  }

  if (startMin % SHOP_HOURS.incrementMin !== 0) {
    return {
      hasConflict: true,
      reason: "invalid-increment",
      conflicts: [],
      conflict: null,
      message: `Start time must fall on a ${SHOP_HOURS.incrementMin}-minute increment.`,
    };
  }

  // Terminal appointments release bay slots and do not participate in active conflicts
  if (typeof candidate.status === "string" && !ACTIVE_STATUS_SET.has(candidate.status)) {
    if (!ALL_STATUS_SET.has(candidate.status)) {
      return {
        hasConflict: true,
        reason: "invalid-input",
        conflicts: [],
        conflict: null,
        message: `Unknown appointment status "${candidate.status}".`,
      };
    }
    return {
      hasConflict: false,
      reason: null,
      conflicts: [],
      conflict: null,
      message: "",
    };
  }

  const overlaps = [];
  for (const apt of list) {
    if (!apt || apt.id === excludeId) continue;
    if (apt.date !== date || apt.bayId !== bay.id) continue;
    if (!ACTIVE_STATUS_SET.has(apt.status)) continue;
    const aptEnd = apt.startMin + apt.durationMin;
    if (apt.startMin < candEnd && startMin < aptEnd) {
      overlaps.push(apt);
    }
  }

  if (overlaps.length > 0) {
    overlaps.sort(compareAppointmentsChronological);
    const first = overlaps[0];
    return {
      hasConflict: true,
      reason: "overlap",
      conflicts: overlaps,
      conflict: first,
      message: `${bay.name} already has ${first.customerName} (${formatVehicleLabel(first)}) booked from ${formatMinutes(first.startMin)} to ${formatMinutes(first.startMin + first.durationMin)}.`,
    };
  }

  if (candidate.status === "in-bay") {
    const occupant = list.find(
      (apt) =>
        apt &&
        apt.id !== excludeId &&
        apt.date === date &&
        apt.bayId === bay.id &&
        apt.status === "in-bay",
    );
    if (occupant) {
      return {
        hasConflict: true,
        reason: "bay-occupied",
        conflicts: [occupant],
        conflict: occupant,
        message: `${bay.name} is currently occupied by ${occupant.vehicleYear} ${occupant.vehicleMake} ${occupant.vehicleModel} (${occupant.customerName}).`,
      };
    }
  }

  return {
    hasConflict: false,
    reason: null,
    conflicts: [],
    conflict: null,
    message: "",
  };
}

export const checkBookingConflict = detectBayConflict;

/**
 * Finds available non-conflicting slots on a date:
 * 1) preferredBayId at or after preferredStartMin
 * 2) remaining bays in bay order at or after preferredStartMin (earliest time first)
 * 3) earlier slots on preferredBayId (< preferredStartMin)
 * 4) earlier slots on remaining bays (< preferredStartMin)
 */
export function findNextOpenSlots(appointments, query = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  if (!query || typeof query !== "object") return [];

  const date = typeof query.date === "string" ? query.date.trim() : "";
  if (!parseIsoDate(date)) return [];

  const svc = query.serviceId ? getServiceById(query.serviceId) : null;
  const durationMin = svc ? svc.durationMin : query.durationMin;
  if (typeof durationMin !== "number" || !Number.isFinite(durationMin) || durationMin <= 0) {
    return [];
  }

  const validStarts = getValidStartTimes(durationMin);
  if (validStarts.length === 0) return [];

  const preferredBay = getBayById(query.preferredBayId) ?? BAYS[0];
  const preferredBayId = preferredBay.id;
  const otherBays = BAYS.filter((b) => b.id !== preferredBayId).map((b) => b.id);

  const rawPrefStart = query.preferredStartMin;
  const preferredStartMin =
    typeof rawPrefStart === "number" && Number.isFinite(rawPrefStart)
      ? Math.max(SHOP_HOURS.openMin, rawPrefStart)
      : SHOP_HOURS.openMin;

  const excludeId = query.excludeId ?? null;
  const status = typeof query.status === "string" && query.status.trim() ? query.status.trim() : undefined;
  const limit = typeof query.limit === "number" && query.limit > 0 ? query.limit : 5;

  const laterStarts = validStarts.filter((min) => min >= preferredStartMin);
  const earlierStarts = validStarts.filter((min) => min < preferredStartMin);

  const results = [];
  const trySlot = (bayId, startMin) => {
    const check = detectBayConflict(
      list,
      { date, bayId, startMin, durationMin, ...(status ? { status } : {}) },
      { excludeId },
    );
    if (!check.hasConflict) {
      results.push({
        date,
        bayId,
        startMin,
        endMin: startMin + durationMin,
        sameBay: bayId === preferredBayId,
      });
      return results.length >= limit;
    }
    return false;
  };

  // Tier 1: Preferred bay at or after preferredStartMin
  for (const startMin of laterStarts) {
    if (trySlot(preferredBayId, startMin)) return results;
  }

  // Tier 2: Other bays in bay order at or after preferredStartMin (earliest time first)
  for (const startMin of laterStarts) {
    for (const bayId of otherBays) {
      if (trySlot(bayId, startMin)) return results;
    }
  }

  // Tier 3: Earlier slots on preferred bay
  for (const startMin of earlierStarts) {
    if (trySlot(preferredBayId, startMin)) return results;
  }

  // Tier 4: Earlier slots on other bays
  for (const startMin of earlierStarts) {
    for (const bayId of otherBays) {
      if (trySlot(bayId, startMin)) return results;
    }
  }

  return results;
}

export function findNextOpenSlot(appointments, query = {}) {
  const slots = findNextOpenSlots(appointments, { ...query, limit: 1 });
  return slots[0] ?? null;
}

/**
 * Transitions an appointment along ALLOWED_TRANSITIONS while enforcing single-vehicle-in-bay guard.
 */
export function transitionAppointmentStatus(appointments, id, toStatus, nowIso = new Date().toISOString()) {
  const list = Array.isArray(appointments) ? appointments : [];
  const index = list.findIndex((apt) => apt && apt.id === id);
  if (index === -1) {
    return {
      ok: false,
      reason: "not-found",
      error: `Appointment "${String(id)}" not found.`,
      conflict: null,
    };
  }

  const current = list[index];
  if (!canTransitionStatus(current.status, toStatus)) {
    return {
      ok: false,
      reason: "invalid-transition",
      error: `Cannot transition appointment from "${current.status}" to "${String(toStatus)}".`,
      conflict: null,
    };
  }

  if (toStatus === "in-bay") {
    const occupant = list.find(
      (apt) =>
        apt &&
        apt.id !== current.id &&
        apt.date === current.date &&
        apt.bayId === current.bayId &&
        apt.status === "in-bay",
    );
    if (occupant) {
      const bay = getBayById(current.bayId);
      const bayName = bay ? bay.name : current.bayId;
      return {
        ok: false,
        reason: "bay-occupied",
        conflict: occupant,
        error: `${bayName} is currently occupied by ${occupant.vehicleYear} ${occupant.vehicleMake} ${occupant.vehicleModel} (${occupant.customerName}). Complete or move that vehicle out before moving another vehicle into the bay.`,
      };
    }
  }

  const updated = {
    ...current,
    status: toStatus,
    updatedAt: nowIso,
  };
  const nextAppointments = list.map((apt, i) => (i === index ? updated : apt));
  return {
    ok: true,
    appointment: updated,
    appointments: nextAppointments,
  };
}

export const transitionAppointment = transitionAppointmentStatus;

/**
 * Atomically creates or updates an appointment after field validation, Catalog lookup,
 * conflict checking, and single-in-bay enforcement.
 */
export function upsertAppointment(appointments, draft, nowIso = new Date().toISOString(), opts = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  if (draft === null || typeof draft !== "object" || Array.isArray(draft)) {
    return {
      ok: false,
      reason: "invalid-input",
      error: "Appointment draft must be an object.",
      errors: ["Appointment draft must be an object."],
      conflict: null,
      suggestedSlot: null,
    };
  }

  const existingIndex =
    typeof draft.id === "string" && draft.id.trim()
      ? list.findIndex((apt) => apt && apt.id === draft.id.trim())
      : -1;
  const existing = existingIndex >= 0 ? list[existingIndex] : null;

  if (existing && draft.status !== undefined && draft.status !== existing.status) {
    if (!canTransitionStatus(existing.status, draft.status)) {
      return {
        ok: false,
        reason: "invalid-transition",
        error: `Cannot transition appointment from "${existing.status}" to "${String(draft.status)}".`,
        errors: [`Cannot transition appointment from "${existing.status}" to "${String(draft.status)}".`],
        conflict: null,
        suggestedSlot: null,
      };
    }
  }

  const merged = existing ? { ...existing, ...draft, id: existing.id } : { ...draft };
  const validation = validateAppointmentInput(merged);
  if (!validation.valid) {
    return {
      ok: false,
      reason: "invalid-input",
      error: validation.errors[0],
      errors: validation.errors,
      conflict: null,
      suggestedSlot: null,
    };
  }

  const normalized = validation.normalized;
  const conflictCheck = detectBayConflict(list, normalized, {
    excludeId: existing ? existing.id : null,
  });

  if (conflictCheck.hasConflict) {
    const suggestedSlot = findNextOpenSlot(list, {
      date: normalized.date,
      preferredBayId: normalized.bayId,
      preferredStartMin: normalized.startMin,
      durationMin: normalized.durationMin,
      status: normalized.status,
      excludeId: existing ? existing.id : null,
    });
    return {
      ok: false,
      reason: conflictCheck.reason,
      error: conflictCheck.message,
      conflict: conflictCheck.conflict,
      conflicts: conflictCheck.conflicts,
      suggestedSlot,
    };
  }

  const idGen = typeof opts.idGenerator === "function" ? opts.idGenerator : defaultIdGenerator;
  const id = existing ? existing.id : normalized.id || idGen();

  const record = {
    id,
    date: normalized.date,
    bayId: normalized.bayId,
    serviceId: normalized.serviceId,
    startMin: normalized.startMin,
    durationMin: normalized.durationMin,
    priceUsd: normalized.priceUsd,
    status: normalized.status,
    customerName: normalized.customerName,
    customerPhone: normalized.customerPhone,
    vehicleYear: normalized.vehicleYear,
    vehicleMake: normalized.vehicleMake,
    vehicleModel: normalized.vehicleModel,
    licensePlate: normalized.licensePlate,
    notes: normalized.notes,
    createdAt: existing ? existing.createdAt : draft.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const nextAppointments = existing
    ? list.map((apt, i) => (i === existingIndex ? record : apt))
    : [...list, record];

  return {
    ok: true,
    appointment: record,
    appointments: nextAppointments,
  };
}

export function createAppointment(appointments, input, opts = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  if (input && typeof input.id === "string" && list.some((apt) => apt && apt.id === input.id.trim())) {
    return {
      ok: false,
      reason: "duplicate-id",
      error: `Appointment ID "${input.id.trim()}" already exists.`,
      conflict: null,
      suggestedSlot: null,
    };
  }
  const nowIso = opts.nowIso ?? new Date().toISOString();
  return upsertAppointment(list, { status: "scheduled", ...input }, nowIso, opts);
}

export function updateAppointment(appointments, id, patch, opts = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const existing = list.find((apt) => apt && apt.id === id);
  if (!existing) {
    return {
      ok: false,
      reason: "not-found",
      error: `Appointment "${String(id)}" not found.`,
      conflict: null,
      suggestedSlot: null,
    };
  }
  const nowIso = opts.nowIso ?? new Date().toISOString();
  return upsertAppointment(list, { ...existing, ...patch, id: existing.id }, nowIso, opts);
}

/**
 * Validates every appointment against Catalog bounds, zero active half-open overlaps,
 * and at most one in-bay vehicle per date and bay.
 */
export function validateScheduleInvariants(appointments) {
  if (!Array.isArray(appointments)) {
    return { valid: false, errors: ["Appointments collection must be an array."] };
  }

  const errors = [];
  const activeByDateBay = new Map();
  const inBayByDateBay = new Map();

  for (let i = 0; i < appointments.length; i += 1) {
    const apt = appointments[i];
    if (!apt || typeof apt !== "object") {
      errors.push(`Appointment at index ${i} must be an object.`);
      continue;
    }

    const label = apt.id || `index ${i}`;
    if (!parseIsoDate(apt.date)) {
      errors.push(`Appointment ${label} has an invalid date "${String(apt.date)}".`);
      continue;
    }
    if (!getBayById(apt.bayId)) {
      errors.push(`Appointment ${label} references invalid bay "${String(apt.bayId)}".`);
      continue;
    }
    const service = getServiceById(apt.serviceId);
    if (!service) {
      errors.push(`Appointment ${label} references invalid service "${String(apt.serviceId)}".`);
      continue;
    }
    if (!ALL_STATUS_SET.has(apt.status)) {
      errors.push(`Appointment ${label} has invalid status "${String(apt.status)}".`);
      continue;
    }

    const durationMin =
      typeof apt.durationMin === "number" && Number.isFinite(apt.durationMin) && apt.durationMin > 0
        ? apt.durationMin
        : service.durationMin;
    if (
      !Number.isInteger(apt.startMin) ||
      apt.startMin < SHOP_HOURS.openMin ||
      apt.startMin + durationMin > SHOP_HOURS.closeMin ||
      apt.startMin % SHOP_HOURS.incrementMin !== 0
    ) {
      errors.push(`Appointment ${label} falls outside the shop operating window or 15-minute increments.`);
      continue;
    }

    if (ACTIVE_STATUS_SET.has(apt.status)) {
      const key = `${apt.date}|${apt.bayId}`;
      const bucket = activeByDateBay.get(key) ?? [];
      for (const prev of bucket) {
        const prevEnd = prev.startMin + prev.durationMin;
        const curEnd = apt.startMin + durationMin;
        if (prev.startMin < curEnd && apt.startMin < prevEnd) {
          errors.push(
            `Active bay overlap on ${apt.date} ${apt.bayId} between ${prev.id || "existing"} and ${label}.`,
          );
        }
      }
      bucket.push({ ...apt, durationMin });
      activeByDateBay.set(key, bucket);

      if (apt.status === "in-bay") {
        const currentOccupant = inBayByDateBay.get(key);
        if (currentOccupant) {
          errors.push(
            `Multiple in-bay vehicles on ${apt.date} ${apt.bayId}: ${currentOccupant.id || "existing"} and ${label}.`,
          );
        } else {
          inBayByDateBay.set(key, apt);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Projects the live 3-bay board snapshot for a given date.
 */
export function getBayBoardSnapshot(appointments, date) {
  const list = Array.isArray(appointments) ? appointments : [];
  const dayList = list.filter((apt) => apt && apt.date === date);

  return getBays().map((bay) => {
    const bayApts = dayList.filter((apt) => apt.bayId === bay.id).sort(compareAppointmentsChronological);
    const activeInBay = bayApts.find((apt) => apt.status === "in-bay") ?? null;
    const readyList = bayApts.filter((apt) => apt.status === "ready");
    const readyVehicle = readyList[0] ?? null;
    const waitingQueue = bayApts.filter((apt) => apt.status === "checked-in");
    const upcomingQueue = bayApts.filter((apt) => apt.status === "scheduled");
    const completedCount = bayApts.filter((apt) => apt.status === "completed").length;

    return {
      bay,
      activeInBay,
      readyVehicle,
      readyQueue: readyList,
      waitingQueue,
      upcomingQueue,
      completedCount,
      totalCount: bayApts.length,
    };
  });
}

/**
 * Computes live daily operational KPIs for a given YYYY-MM-DD date.
 */
export function computeDailyKpis(appointments, date) {
  const list = Array.isArray(appointments) ? appointments : [];
  const dayList = list.filter((apt) => apt && apt.date === date);

  let scheduledCount = 0;
  let checkedInCount = 0;
  let inBayCount = 0;
  let readyCount = 0;
  let completedCount = 0;
  let noShowCount = 0;
  let cancelledCount = 0;
  let completedRevenueUsd = 0;
  let projectedRevenueUsd = 0;
  const occupiedBays = new Set();

  for (const apt of dayList) {
    const price =
      typeof apt.priceUsd === "number" && Number.isFinite(apt.priceUsd)
        ? apt.priceUsd
        : (getServiceById(apt.serviceId)?.priceUsd ?? 0);

    switch (apt.status) {
      case "scheduled":
        scheduledCount += 1;
        projectedRevenueUsd += price;
        break;
      case "checked-in":
        checkedInCount += 1;
        projectedRevenueUsd += price;
        break;
      case "in-bay":
        inBayCount += 1;
        occupiedBays.add(apt.bayId);
        projectedRevenueUsd += price;
        break;
      case "ready":
        readyCount += 1;
        projectedRevenueUsd += price;
        break;
      case "completed":
        completedCount += 1;
        completedRevenueUsd += price;
        projectedRevenueUsd += price;
        break;
      case "no-show":
        noShowCount += 1;
        break;
      case "cancelled":
        cancelledCount += 1;
        break;
      default:
        break;
    }
  }

  const activeCount = scheduledCount + checkedInCount + inBayCount + readyCount;
  const nextOpenSlot = parseIsoDate(date)
    ? findNextOpenSlot(list, {
        date,
        preferredBayId: BAYS[0].id,
        preferredStartMin: SHOP_HOURS.openMin,
        durationMin: 30,
      })
    : null;

  return {
    date,
    totalBooked: dayList.length,
    activeCount,
    scheduledCount,
    checkedInCount,
    inBayCount,
    readyCount,
    completedCount,
    noShowCount,
    cancelledCount,
    baysOccupied: occupiedBays.size,
    totalBays: BAYS.length,
    completedRevenueUsd,
    projectedRevenueUsd,
    nextOpenSlot,
  };
}

/**
 * Filters appointments using logical AND across date, text search, bayId, status, and serviceId,
 * sorted deterministically by date asc, startMin asc, bayId asc, id asc.
 */
export function filterQueue(appointments, criteria = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const {
    date = "",
    search = "",
    bayId = "all",
    status = "all",
    serviceId = "all",
  } = criteria ?? {};

  const queryText = String(search ?? "").trim().toLowerCase();
  const queryDigits = normalizePhoneDigits(queryText);

  return list
    .filter((apt) => {
      if (!apt) return false;
      if (date && date !== "all" && apt.date !== date) return false;
      if (bayId && bayId !== "all" && apt.bayId !== bayId) return false;
      if (status && status !== "all" && apt.status !== status) return false;
      if (serviceId && serviceId !== "all" && apt.serviceId !== serviceId) return false;

      if (queryText) {
        const svc = getServiceById(apt.serviceId);
        const vehicleFull = `${apt.vehicleYear ?? ""} ${apt.vehicleMake ?? ""} ${apt.vehicleModel ?? ""}`.trim();
        const phoneDigits = normalizePhoneDigits(apt.customerPhone);
        const haystacks = [
          apt.customerName,
          apt.customerPhone,
          phoneDigits,
          String(apt.vehicleYear ?? ""),
          apt.vehicleMake,
          apt.vehicleModel,
          vehicleFull,
          apt.licensePlate,
          apt.notes,
          svc?.name ?? "",
          svc?.shortName ?? "",
        ];

        const matchedText = haystacks.some((field) =>
          String(field ?? "").toLowerCase().includes(queryText),
        );
        const matchedDigits =
          queryDigits.length >= 3 && phoneDigits.includes(queryDigits);

        if (!matchedText && !matchedDigits) return false;
      }

      return true;
    })
    .sort(compareAppointmentsChronological);
}

/**
 * Aggregates customer and vehicle visit history matching normalized plate, phone (>=7 digits), or name.
 */
export function getCustomerVehicleHistory(appointments, target) {
  const list = Array.isArray(appointments) ? appointments : [];

  let targetPlate = "";
  let targetPhoneDigits = "";
  let targetName = "";

  if (typeof target === "string") {
    const trimmed = target.trim();
    targetPlate = normalizePlate(trimmed);
    targetPhoneDigits = normalizePhoneDigits(trimmed);
    targetName = normalizeName(trimmed);
  } else if (target && typeof target === "object") {
    targetPlate = normalizePlate(target.licensePlate);
    targetPhoneDigits = normalizePhoneDigits(target.customerPhone);
    targetName = normalizeName(target.customerName);
  }

  const matched = list
    .filter((apt) => {
      if (!apt) return false;
      const aptPlate = normalizePlate(apt.licensePlate);
      const aptPhoneDigits = normalizePhoneDigits(apt.customerPhone);
      const aptName = normalizeName(apt.customerName);

      if (targetPlate && aptPlate && aptPlate === targetPlate) return true;
      if (targetPhoneDigits.length >= 7 && aptPhoneDigits.length >= 7 && aptPhoneDigits === targetPhoneDigits) {
        return true;
      }
      if (targetName && aptName && aptName === targetName) return true;
      return false;
    })
    .sort(compareAppointmentsNewestFirst);

  const latest = matched[0] ?? null;
  const completedVisits = matched.filter((apt) => apt.status === "completed");
  const totalSpendUsd = completedVisits.reduce((sum, apt) => {
    const price =
      typeof apt.priceUsd === "number" && Number.isFinite(apt.priceUsd)
        ? apt.priceUsd
        : (getServiceById(apt.serviceId)?.priceUsd ?? 0);
    return sum + price;
  }, 0);

  const vehiclesSet = new Set();
  for (const apt of matched) {
    const label = formatVehicleLabel(apt);
    if (label) vehiclesSet.add(label);
  }

  return {
    customerName: latest?.customerName ?? (typeof target === "object" ? target?.customerName ?? "" : ""),
    customerPhone: latest?.customerPhone ?? (typeof target === "object" ? target?.customerPhone ?? "" : ""),
    vehicles: [...vehiclesSet],
    visitCount: matched.length,
    completedCount: completedVisits.length,
    totalSpendUsd,
    lastVisitDate: latest?.date ?? null,
    lastServiceId: latest?.serviceId ?? null,
    appointments: matched,
  };
}

/**
 * Builds a pre-filled return-visit booking draft with customer, vehicle, most recent service,
 * and earliest open bay slot on todayDate (falling back to next day if todayDate is completely full).
 */
export function buildReturnVisitDraft(appointments, target, todayDate) {
  const list = Array.isArray(appointments) ? appointments : [];
  const history = getCustomerVehicleHistory(list, target);
  const seed = history.appointments[0] ?? (target && typeof target === "object" ? target : {});

  const service = getServiceById(seed.serviceId) ?? getServiceById("full-synthetic");
  const preferredBayId = getBayById(seed.bayId)?.id ?? BAYS[0].id;

  let slot = parseIsoDate(todayDate)
    ? findNextOpenSlot(list, {
        date: todayDate,
        preferredBayId,
        preferredStartMin: SHOP_HOURS.openMin,
        durationMin: service.durationMin,
      })
    : null;

  if (!slot && parseIsoDate(todayDate)) {
    const tomorrow = shiftIsoDate(todayDate, 1);
    slot = findNextOpenSlot(list, {
      date: tomorrow,
      preferredBayId,
      preferredStartMin: SHOP_HOURS.openMin,
      durationMin: service.durationMin,
    });
  }

  return {
    date: slot?.date ?? todayDate,
    bayId: slot?.bayId ?? preferredBayId,
    serviceId: service.id,
    startMin: slot?.startMin ?? SHOP_HOURS.openMin,
    durationMin: service.durationMin,
    priceUsd: service.priceUsd,
    status: "scheduled",
    customerName: seed.customerName ?? "",
    customerPhone: seed.customerPhone ?? "",
    vehicleYear: seed.vehicleYear ?? "",
    vehicleMake: seed.vehicleMake ?? "",
    vehicleModel: seed.vehicleModel ?? "",
    licensePlate: seed.licensePlate ?? "",
    notes: "",
  };
}
