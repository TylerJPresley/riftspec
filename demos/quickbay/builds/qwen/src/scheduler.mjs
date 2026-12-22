// SPDX-License-Identifier: MIT
/**
 * QuickBay Auto Service — Scheduler (Layer 3: rsb-detail-scheduler.md)
 *
 * The single authoritative scheduling engine: booking input validation,
 * half-open `[startMin, startMin + durationMin)` bay overlap detection, the
 * physical single-vehicle-in-bay guard, next-open-slot recovery, the
 * seven-status lifecycle state machine, daily KPI aggregation, multi-criteria
 * queue filtering, and customer & vehicle history aggregation.
 *
 * Pure and synchronous: zero DOM references, zero clock reads (callers inject
 * `nowIso` and `idGenerator`), zero external dependencies.
 */

import {
  getBayById,
  getBays,
  getServiceById,
  getShopHours,
  formatMinutes,
  formatTime24,
} from "./catalog.mjs";

export const ACTIVE_STATUSES = Object.freeze(["scheduled", "checked-in", "in-bay", "ready"]);
export const TERMINAL_STATUSES = Object.freeze(["completed", "no-show", "cancelled"]);
export const ALL_STATUSES = Object.freeze([
  "scheduled",
  "checked-in",
  "in-bay",
  "ready",
  "completed",
  "no-show",
  "cancelled",
]);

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

export const STATUS_LABELS = Object.freeze({
  scheduled: "Scheduled",
  "checked-in": "Checked In",
  "in-bay": "In Bay",
  ready: "Ready",
  completed: "Completed",
  "no-show": "No-Show",
  cancelled: "Cancelled",
});

const PHONE_ALLOWED_RE = /^[0-9+().\-\s]+$/;
const APPOINTMENT_FIELDS = Object.freeze([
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

export const FIELD_LIMITS = Object.freeze({
  customerName: 80,
  customerPhone: 20,
  vehicleMake: 40,
  vehicleModel: 40,
  licensePlate: 16,
  notes: 280,
});

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function trimString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function endMinOf(appointment) {
  return appointment.startMin + appointment.durationMin;
}

function isActive(appointment) {
  return ACTIVE_STATUSES.includes(appointment.status);
}

function overlaps(a, b) {
  return a.startMin < endMinOf(b) && b.startMin < endMinOf(a);
}

function normalizePlate(plate) {
  if (typeof plate !== "string") return "";
  return plate.toUpperCase().replace(/[\s-]/g, "");
}

function normalizePhone(phone) {
  if (typeof phone !== "string") return "";
  return phone.replace(/\D/g, "");
}

function normalizeName(name) {
  return trimString(name).toLowerCase();
}

function vehicleLabel(appointment) {
  return `${appointment.vehicleYear} ${appointment.vehicleMake} ${appointment.vehicleModel}`.trim();
}

function defaultIdGenerator() {
  return `apt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** Forward one-click progression target, or `null` for terminal statuses. */
export function getNextPrimaryStatus(status) {
  return PRIMARY_NEXT_STATUS[status] ?? null;
}

export function canTransitionStatus(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

/**
 * Validate a booking draft against Catalog references and the operating window.
 * Returns `{ ok: true, value }` or `{ ok: false, error, field }`.
 */
export function validateAppointmentInput(draft) {
  if (!isPlainObject(draft)) {
    return { ok: false, error: "Booking draft must be an object.", field: null };
  }

  const date = trimString(draft.date);
  if (!isIsoDate(date)) {
    return { ok: false, error: "Date must be a valid YYYY-MM-DD value.", field: "date" };
  }

  const bayId = trimString(draft.bayId);
  if (!getBayById(bayId)) {
    return { ok: false, error: "Select a valid service bay.", field: "bayId" };
  }

  const serviceId = trimString(draft.serviceId);
  const service = getServiceById(serviceId);
  if (!service) {
    return { ok: false, error: "Select a valid service package.", field: "serviceId" };
  }

  const startMin = draft.startMin;
  const { openMin, closeMin, incrementMin } = getShopHours();
  if (!Number.isInteger(startMin)) {
    return { ok: false, error: "Start time must be a whole minute value.", field: "startMin" };
  }
  if (startMin < openMin) {
    return { ok: false, error: `Bookings open at ${formatTime24(openMin)}.`, field: "startMin" };
  }
  if (startMin % incrementMin !== 0) {
    return { ok: false, error: `Start times advance in ${incrementMin}-minute increments.`, field: "startMin" };
  }
  if (startMin + service.durationMin > closeMin) {
    return {
      ok: false,
      error: `A ${service.durationMin}-minute service must start by ${formatTime24(closeMin - service.durationMin)}.`,
      field: "startMin",
    };
  }

  const customerName = trimString(draft.customerName);
  if (customerName.length < 1) {
    return { ok: false, error: "Customer name is required.", field: "customerName" };
  }
  if (customerName.length > FIELD_LIMITS.customerName) {
    return {
      ok: false,
      error: `Customer name must be ${FIELD_LIMITS.customerName} characters or fewer.`,
      field: "customerName",
    };
  }

  const customerPhone = trimString(draft.customerPhone);
  if (customerPhone.length < 7 || customerPhone.length > FIELD_LIMITS.customerPhone) {
    return {
      ok: false,
      error: "Phone must be 7 to 20 characters.",
      field: "customerPhone",
    };
  }
  if (!PHONE_ALLOWED_RE.test(customerPhone)) {
    return {
      ok: false,
      error: "Phone may only contain digits, spaces, and ( ) + . - characters.",
      field: "customerPhone",
    };
  }
  if (normalizePhone(customerPhone).length < 7) {
    return { ok: false, error: "Phone must contain at least 7 digits.", field: "customerPhone" };
  }

  const vehicleYear = draft.vehicleYear;
  if (!Number.isInteger(vehicleYear) || vehicleYear < 1950 || vehicleYear > 2035) {
    return { ok: false, error: "Vehicle year must be between 1950 and 2035.", field: "vehicleYear" };
  }

  const vehicleMake = trimString(draft.vehicleMake);
  if (vehicleMake.length < 1 || vehicleMake.length > FIELD_LIMITS.vehicleMake) {
    return {
      ok: false,
      error: `Vehicle make must be 1 to ${FIELD_LIMITS.vehicleMake} characters.`,
      field: "vehicleMake",
    };
  }

  const vehicleModel = trimString(draft.vehicleModel);
  if (vehicleModel.length < 1 || vehicleModel.length > FIELD_LIMITS.vehicleModel) {
    return {
      ok: false,
      error: `Vehicle model must be 1 to ${FIELD_LIMITS.vehicleModel} characters.`,
      field: "vehicleModel",
    };
  }

  const licensePlate = trimString(draft.licensePlate);
  if (licensePlate.length > FIELD_LIMITS.licensePlate) {
    return {
      ok: false,
      error: `License plate must be ${FIELD_LIMITS.licensePlate} characters or fewer.`,
      field: "licensePlate",
    };
  }

  const notes = trimString(draft.notes);
  if (notes.length > FIELD_LIMITS.notes) {
    return {
      ok: false,
      error: `Notes must be ${FIELD_LIMITS.notes} characters or fewer.`,
      field: "notes",
    };
  }

  const status = trimString(draft.status) || "scheduled";
  if (!ALL_STATUSES.includes(status)) {
    return { ok: false, error: "Unknown appointment status.", field: "status" };
  }

  return {
    ok: true,
    value: {
      id: trimString(draft.id) || null,
      date,
      bayId,
      serviceId,
      startMin,
      durationMin: service.durationMin,
      priceUsd: service.priceUsd,
      status,
      customerName,
      customerPhone,
      vehicleYear,
      vehicleMake,
      vehicleModel,
      licensePlate,
      notes,
    },
  };
}

/**
 * Detect every reason a candidate booking cannot be saved on its bay.
 *
 * `opts.excludeId` skips the candidate's own record while editing.
 * `opts.allowStatuses` narrows the comparison set (defaults to active statuses).
 */
export function detectBayConflict(appointments, candidate, opts = {}) {
  const { excludeId = null, allowStatuses = ACTIVE_STATUSES } = opts;
  const list = Array.isArray(appointments) ? appointments : [];

  if (!isPlainObject(candidate)) {
    return { hasConflict: false, reason: null, conflicts: [], message: "" };
  }

  const service = getServiceById(candidate.serviceId);
  const durationMin = Number.isInteger(candidate.durationMin)
    ? candidate.durationMin
    : service
      ? service.durationMin
      : 0;
  const { openMin, closeMin, incrementMin } = getShopHours();
  const startMin = candidate.startMin;

  if (!Number.isInteger(startMin) || startMin % incrementMin !== 0) {
    return {
      hasConflict: true,
      reason: "invalid-increment",
      conflicts: [],
      message: `Start times advance in ${incrementMin}-minute increments.`,
    };
  }
  if (startMin < openMin || startMin + durationMin > closeMin) {
    return {
      hasConflict: true,
      reason: "out-of-hours",
      conflicts: [],
      message: `This service must start between ${formatTime24(openMin)} and ${formatTime24(closeMin - durationMin)}.`,
    };
  }

  const candidateWindow = { startMin, durationMin };
  const sameBayActive = list.filter(
    (appointment) =>
      appointment.date === candidate.date &&
      appointment.bayId === candidate.bayId &&
      appointment.id !== excludeId &&
      allowStatuses.includes(appointment.status),
  );

  const overlapping = sameBayActive.filter((appointment) => overlaps(candidateWindow, appointment));
  if (overlapping.length > 0) {
    const blocking = overlapping[0];
    return {
      hasConflict: true,
      reason: "overlap",
      conflicts: overlapping,
      message: `${getBayById(candidate.bayId).name} is booked ${formatMinutes(blocking.startMin)} to ${formatMinutes(
        endMinOf(blocking),
      )} for ${blocking.customerName}.`,
    };
  }

  if (candidate.status === "in-bay") {
    const occupied = sameBayActive.filter((appointment) => appointment.status === "in-bay");
    if (occupied.length > 0) {
      return {
        hasConflict: true,
        reason: "bay-occupied",
        conflicts: occupied,
        message: `${getBayById(candidate.bayId).name} already holds ${occupied[0].customerName}'s vehicle.`,
      };
    }
  }

  return { hasConflict: false, reason: null, conflicts: [], message: "" };
}

function slotIsFree(list, date, bayId, startMin, durationMin, excludeId) {
  const window = { startMin, durationMin };
  return !list.some(
    (appointment) =>
      appointment.date === date &&
      appointment.bayId === bayId &&
      appointment.id !== excludeId &&
      isActive(appointment) &&
      overlaps(window, appointment),
  );
}

/**
 * Earliest conflict-free slot: the requested bay at or after the preferred
 * start, then the remaining bays in bay order at or after that time, then
 * earlier openings on the same date.
 */
export function findNextOpenSlot(appointments, query = {}) {
  const options = findNextOpenSlots(appointments, query);
  return options.length > 0 ? options[0] : null;
}

export function findNextOpenSlots(appointments, query = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const date = trimString(query.date);
  const service = getServiceById(trimString(query.serviceId));
  if (!isIsoDate(date) || !service) return [];

  const durationMin = service.durationMin;
  const { openMin, closeMin, incrementMin } = getShopHours();
  const requestedBayId = trimString(query.bayId);
  const preferredStart = Number.isInteger(query.preferredStartMin) ? query.preferredStartMin : openMin;
  const excludeId = query.excludeId ?? null;

  const bayOrder = getBays().map((bay) => bay.id);
  const orderedBays = bayOrder.includes(requestedBayId)
    ? [requestedBayId, ...bayOrder.filter((id) => id !== requestedBayId)]
    : bayOrder;

  const candidates = [];
  for (let startMin = openMin; startMin + durationMin <= closeMin; startMin += incrementMin) {
    candidates.push(startMin);
  }

  const atOrAfter = candidates.filter((startMin) => startMin >= preferredStart);
  const earlier = candidates.filter((startMin) => startMin < preferredStart);

  for (const bayId of orderedBays) {
    for (const startMin of atOrAfter) {
      if (slotIsFree(list, date, bayId, startMin, durationMin, excludeId)) {
        return [
          {
            date,
            bayId,
            startMin,
            endMin: startMin + durationMin,
            sameBay: bayId === requestedBayId,
          },
        ];
      }
    }
  }

  for (const bayId of orderedBays) {
    for (const startMin of earlier) {
      if (slotIsFree(list, date, bayId, startMin, durationMin, excludeId)) {
        return [
          {
            date,
            bayId,
            startMin,
            endMin: startMin + durationMin,
            sameBay: bayId === requestedBayId,
          },
        ];
      }
    }
  }

  return [];
}

/**
 * Scan an entire collection for schedule invariant violations: overlapping
 * active bay slots and more than one `in-bay` vehicle on any date and bay.
 */
export function validateScheduleInvariants(appointments) {
  const errors = [];
  const list = Array.isArray(appointments) ? appointments : [];

  const byBayDate = new Map();
  for (const appointment of list) {
    const key = `${appointment.date}|${appointment.bayId}`;
    if (!byBayDate.has(key)) byBayDate.set(key, []);
    byBayDate.get(key).push(appointment);
  }

  for (const [key, group] of [...byBayDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const active = group.filter(isActive).sort((a, b) => a.startMin - b.startMin);
    const label = (appointment) => appointment.id || appointment.customerName || "unnamed appointment";
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (overlaps(active[i], active[j])) {
          errors.push(
            `Overlapping active slots on ${key}: ${label(active[i])} (${formatTime24(
              active[i].startMin,
            )}) and ${label(active[j])} (${formatTime24(active[j].startMin)}).`,
          );
        }
      }
    }
    const inBay = group.filter((appointment) => appointment.status === "in-bay");
    if (inBay.length > 1) {
      errors.push(
        `${inBay.length} vehicles marked In Bay on ${key}: ${inBay.map((a) => a.id).join(", ")}.`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Create or update an appointment. Never mutates the input array.
 * Returns `{ ok: true, appointments, appointment }` or
 * `{ ok: false, error, conflict, field }`.
 */
export function upsertAppointment(appointments, draft, opts = {}) {
  const { nowIso = null, idGenerator = defaultIdGenerator } = opts;
  const list = Array.isArray(appointments) ? appointments : [];

  const validation = validateAppointmentInput(draft);
  if (!validation.ok) {
    return { ok: false, error: validation.error, field: validation.field, conflict: null };
  }
  const value = validation.value;

  const existing = value.id ? list.find((appointment) => appointment.id === value.id) : null;
  const id = existing ? existing.id : idGenerator();

  const record = {
    id,
    date: value.date,
    bayId: value.bayId,
    serviceId: value.serviceId,
    startMin: value.startMin,
    durationMin: value.durationMin,
    priceUsd: value.priceUsd,
    status: value.status,
    customerName: value.customerName,
    customerPhone: value.customerPhone,
    vehicleYear: value.vehicleYear,
    vehicleMake: value.vehicleMake,
    vehicleModel: value.vehicleModel,
    licensePlate: value.licensePlate,
    notes: value.notes,
    createdAt: existing ? existing.createdAt : nowIso || new Date().toISOString(),
    updatedAt: nowIso || new Date().toISOString(),
  };

  const conflict = detectBayConflict(list, record, { excludeId: id });
  if (conflict.hasConflict) {
    return { ok: false, error: conflict.message, field: null, conflict };
  }

  const next = existing
    ? list.map((appointment) => (appointment.id === id ? record : appointment))
    : [...list, record];

  return { ok: true, appointments: next, appointment: record };
}

/**
 * Advance an appointment through the lifecycle. Enforces `ALLOWED_TRANSITIONS`
 * and the physical single-vehicle-in-bay guard. Never mutates the input array.
 */
export function transitionAppointmentStatus(appointments, id, toStatus, opts = {}) {
  const { nowIso = null } = opts;
  const list = Array.isArray(appointments) ? appointments : [];
  const appointment = list.find((item) => item.id === id);

  if (!appointment) {
    return { ok: false, reason: "not-found", appointment: null, appointments: list, error: "Appointment not found." };
  }
  if (!ALL_STATUSES.includes(toStatus)) {
    return {
      ok: false,
      reason: "invalid-transition",
      appointment,
      appointments: list,
      error: "Unknown target status.",
    };
  }
  if (!canTransitionStatus(appointment.status, toStatus)) {
    return {
      ok: false,
      reason: "invalid-transition",
      appointment,
      appointments: list,
      error: `${STATUS_LABELS[appointment.status]} cannot move to ${STATUS_LABELS[toStatus]}.`,
    };
  }

  if (toStatus === "in-bay") {
    const occupied = list.filter(
      (item) =>
        item.id !== id &&
        item.date === appointment.date &&
        item.bayId === appointment.bayId &&
        item.status === "in-bay",
    );
    if (occupied.length > 0) {
      return {
        ok: false,
        reason: "bay-occupied",
        appointment,
        appointments: list,
        conflict: occupied[0],
        error: `${getBayById(appointment.bayId).name} already holds ${occupied[0].customerName}'s vehicle.`,
      };
    }
  }

  const updated = {
    ...appointment,
    status: toStatus,
    updatedAt: nowIso || new Date().toISOString(),
  };
  const next = list.map((item) => (item.id === id ? updated : item));
  return { ok: true, appointments: next, appointment: updated, reason: null, error: null };
}

/** One ordered entry per Catalog bay for the live floor board. */
export function getBayBoardSnapshot(appointments, date) {
  const list = Array.isArray(appointments) ? appointments : [];
  const onDate = list.filter((appointment) => appointment.date === date);
  const byStart = (a, b) => a.startMin - b.startMin;

  return getBays().map((bay) => {
    const bayAppointments = onDate.filter((appointment) => appointment.bayId === bay.id);
    const active = bayAppointments.filter(isActive);
    return {
      bay,
      activeInBay: bayAppointments.find((appointment) => appointment.status === "in-bay") || null,
      readyVehicle:
        bayAppointments
          .filter((appointment) => appointment.status === "ready")
          .sort(byStart)[0] || null,
      waitingQueue: bayAppointments
        .filter((appointment) => appointment.status === "checked-in")
        .sort(byStart),
      upcomingQueue: bayAppointments
        .filter((appointment) => appointment.status === "scheduled")
        .sort(byStart),
      completedCount: bayAppointments.filter((appointment) => appointment.status === "completed").length,
      totalCount: bayAppointments.length,
      activeCount: active.length,
    };
  });
}

/** Live daily KPI summary for one date. */
export function computeDailyKpis(appointments, date) {
  const list = Array.isArray(appointments) ? appointments : [];
  const onDate = list.filter((appointment) => appointment.date === date);
  const count = (status) => onDate.filter((appointment) => appointment.status === status).length;

  const revenueStatuses = ["scheduled", "checked-in", "in-bay", "ready", "completed"];
  const completedRevenueUsd = onDate
    .filter((appointment) => appointment.status === "completed")
    .reduce((sum, appointment) => sum + appointment.priceUsd, 0);
  const projectedRevenueUsd = onDate
    .filter((appointment) => revenueStatuses.includes(appointment.status))
    .reduce((sum, appointment) => sum + appointment.priceUsd, 0);

  const bays = getBays();
  const baysOccupied = bays.filter((bay) =>
    onDate.some((appointment) => appointment.bayId === bay.id && appointment.status === "in-bay"),
  ).length;

  const nextOpenSlot = findNextOpenSlot(list, {
    date,
    bayId: "all",
    serviceId: "conventional-oil",
    preferredStartMin: getShopHours().openMin,
  });

  return {
    date,
    totalBooked: onDate.length,
    activeCount: onDate.filter(isActive).length,
    scheduledCount: count("scheduled"),
    checkedInCount: count("checked-in"),
    inBayCount: count("in-bay"),
    readyCount: count("ready"),
    completedCount: count("completed"),
    noShowCount: count("no-show"),
    cancelledCount: count("cancelled"),
    baysOccupied,
    totalBays: bays.length,
    completedRevenueUsd,
    projectedRevenueUsd,
    nextOpenSlot,
  };
}

function matchesSearch(appointment, needle) {
  if (!needle) return true;
  const lower = needle.toLowerCase();
  const haystack = [
    appointment.customerName,
    appointment.customerPhone,
    normalizePhone(appointment.customerPhone),
    String(appointment.vehicleYear),
    appointment.vehicleMake,
    appointment.vehicleModel,
    vehicleLabel(appointment),
    appointment.licensePlate,
    appointment.notes,
    getServiceById(appointment.serviceId)?.name || "",
  ];
  return haystack.some((value) => typeof value === "string" && value.toLowerCase().includes(lower));
}

/**
 * Multi-criteria queue filter. All supplied criteria combine as a logical AND;
 * results sort by date, startMin, bayId, then id.
 */
export function filterQueue(appointments, criteria = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const date = trimString(criteria.date);
  const search = trimString(criteria.search);
  const bayId = trimString(criteria.bayId) || "all";
  const status = trimString(criteria.status) || "all";
  const serviceId = trimString(criteria.serviceId) || "all";

  const matched = list.filter((appointment) => {
    if (date && appointment.date !== date) return false;
    if (bayId !== "all" && appointment.bayId !== bayId) return false;
    if (status !== "all" && appointment.status !== status) return false;
    if (serviceId !== "all" && appointment.serviceId !== serviceId) return false;
    if (!matchesSearch(appointment, search)) return false;
    return true;
  });

  return matched.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.startMin !== b.startMin) return a.startMin - b.startMin;
    if (a.bayId !== b.bayId) return a.bayId.localeCompare(b.bayId);
    return a.id.localeCompare(b.id);
  });
}

/** Aggregate every recorded visit for a customer, vehicle, or plate. */
export function getCustomerVehicleHistory(appointments, target = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const plate = normalizePlate(target.licensePlate);
  const phone = normalizePhone(target.customerPhone);
  const name = normalizeName(target.customerName);

  const matched = list.filter((appointment) => {
    if (plate && normalizePlate(appointment.licensePlate) === plate) return true;
    if (phone.length >= 7 && normalizePhone(appointment.customerPhone) === phone) return true;
    if (name && normalizeName(appointment.customerName) === name) return true;
    return false;
  });

  const sorted = matched.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.startMin - a.startMin;
  });

  const vehicles = [];
  for (const appointment of sorted) {
    const label = vehicleLabel(appointment);
    if (label && !vehicles.includes(label)) vehicles.push(label);
  }

  const completed = sorted.filter((appointment) => appointment.status === "completed");
  const newest = sorted[0] || null;

  return {
    customerName: newest ? newest.customerName : trimString(target.customerName),
    customerPhone: newest ? newest.customerPhone : trimString(target.customerPhone),
    vehicles,
    visitCount: sorted.length,
    completedCount: completed.length,
    totalSpendUsd: completed.reduce((sum, appointment) => sum + appointment.priceUsd, 0),
    lastVisitDate: newest ? newest.date : null,
    lastServiceId: newest ? newest.serviceId : null,
    appointments: sorted,
  };
}

/**
 * Pre-filled return-visit draft carrying the customer, vehicle, most recent
 * package, and the earliest open slot on `todayDate`.
 */
export function buildReturnVisitDraft(appointments, target = {}, todayDate) {
  const history = getCustomerVehicleHistory(appointments, target);
  const newest = history.appointments[0] || null;
  const serviceId = history.lastServiceId || "conventional-oil";
  const service = getServiceById(serviceId);
  const { openMin } = getShopHours();

  const slot = findNextOpenSlot(appointments, {
    date: todayDate,
    bayId: "all",
    serviceId,
    preferredStartMin: openMin,
  });

  const draft = {
    date: todayDate,
    bayId: slot ? slot.bayId : getBays()[0].id,
    serviceId,
    startMin: slot ? slot.startMin : openMin,
    status: "scheduled",
    customerName: history.customerName,
    customerPhone: history.customerPhone,
    vehicleYear: newest ? newest.vehicleYear : 2020,
    vehicleMake: newest ? newest.vehicleMake : "",
    vehicleModel: newest ? newest.vehicleModel : "",
    licensePlate: newest ? newest.licensePlate : "",
    notes: "",
  };

  return { draft, slot, history };
}

export { APPOINTMENT_FIELDS, vehicleLabel, normalizePlate, normalizePhone };