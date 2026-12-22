import {
  SERVICES,
  SHOP_HOURS,
  formatMinutes,
  getBayById,
  getBays,
  getServiceById,
  getShopHours,
  getValidStartTimes,
  isIsoDate,
} from "./catalog.mjs";

export const ACTIVE_STATUSES = Object.freeze([
  "scheduled",
  "checked-in",
  "in-bay",
  "ready",
]);

export const TERMINAL_STATUSES = Object.freeze([
  "completed",
  "no-show",
  "cancelled",
]);

export const ALL_STATUSES = Object.freeze([
  ...ACTIVE_STATUSES,
  ...TERMINAL_STATUSES,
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

const ACTIVE_STATUS_SET = new Set(ACTIVE_STATUSES);
const ALL_STATUS_SET = new Set(ALL_STATUSES);
const PRIMARY_NEXT_MAP = Object.freeze({
  scheduled: "checked-in",
  "checked-in": "in-bay",
  "in-bay": "ready",
  ready: "completed",
});

const PHONE_CHAR_RE = /^[0-9+().\-\s]+$/;
const STRICT_YEAR_RE = /^\d{4}$/;
const STRICT_INT_RE = /^\d+$/;

export function isActiveStatus(status) {
  return typeof status === "string" && ACTIVE_STATUS_SET.has(status);
}

export function getNextPrimaryStatus(status) {
  if (typeof status !== "string" || !Object.hasOwn(PRIMARY_NEXT_MAP, status)) {
    return null;
  }
  return PRIMARY_NEXT_MAP[status];
}

export function canTransitionStatus(fromStatus, toStatus) {
  if (
    typeof fromStatus !== "string" ||
    typeof toStatus !== "string" ||
    !Object.hasOwn(ALLOWED_TRANSITIONS, fromStatus)
  ) {
    return false;
  }
  return ALLOWED_TRANSITIONS[fromStatus].includes(toStatus);
}

function parseStartMin(raw) {
  if (typeof raw === "number") {
    return Number.isInteger(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (STRICT_INT_RE.test(trimmed)) {
      return Number(trimmed);
    }
  }
  return null;
}

function parseVehicleYear(raw) {
  if (typeof raw === "number") {
    return Number.isInteger(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (STRICT_YEAR_RE.test(trimmed)) {
      return Number(trimmed);
    }
  }
  return null;
}

export function validateAppointmentInput(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
    return {
      valid: false,
      errors: { form: "Appointment input must be an object." },
      sanitized: null,
    };
  }

  const errors = {};
  const hours = getShopHours();

  const date = typeof draft.date === "string" ? draft.date.trim() : "";
  if (!isIsoDate(date)) {
    errors.date = "Select a valid YYYY-MM-DD date.";
  }

  const bayId = typeof draft.bayId === "string" ? draft.bayId.trim() : "";
  const bay = getBayById(bayId);
  if (!bay) {
    errors.bayId = "Select a valid service bay.";
  }

  const serviceId = typeof draft.serviceId === "string" ? draft.serviceId.trim() : "";
  const service = getServiceById(serviceId);
  if (!service) {
    errors.serviceId = "Select a valid service package.";
  }

  const startMin = parseStartMin(draft.startMin);
  if (startMin === null) {
    errors.startMin = "Select a valid start time.";
  } else if (startMin < hours.openMin || startMin >= hours.closeMin) {
    errors.startMin = `Start time must be within shop hours (${hours.openLabel}–${hours.closeLabel}).`;
  } else if (startMin % hours.incrementMin !== 0) {
    errors.startMin = `Start time must be on a ${hours.incrementMin}-minute increment.`;
  } else if (service && startMin + service.durationMin > hours.closeMin) {
    errors.startMin = `Service ends past closing time (${hours.closeLabel}).`;
  }

  let status = "scheduled";
  if (draft.status !== undefined && draft.status !== null && draft.status !== "") {
    if (typeof draft.status === "string" && ALL_STATUS_SET.has(draft.status.trim())) {
      status = draft.status.trim();
    } else {
      errors.status = "Invalid appointment status.";
    }
  }

  const customerName = typeof draft.customerName === "string" ? draft.customerName.trim() : "";
  if (customerName.length < 1 || customerName.length > 80) {
    errors.customerName = "Customer name is required (1–80 characters).";
  }

  const customerPhone = typeof draft.customerPhone === "string" ? draft.customerPhone.trim() : "";
  const phoneDigits = customerPhone.replace(/\D/g, "");
  if (
    customerPhone.length < 7 ||
    customerPhone.length > 20 ||
    !PHONE_CHAR_RE.test(customerPhone) ||
    phoneDigits.length < 7
  ) {
    errors.customerPhone = "Enter a valid phone number (7–20 characters, at least 7 digits).";
  }

  const vehicleYear = parseVehicleYear(draft.vehicleYear);
  if (vehicleYear === null || vehicleYear < 1950 || vehicleYear > 2035) {
    errors.vehicleYear = "Vehicle year must be between 1950 and 2035.";
  }

  const vehicleMake = typeof draft.vehicleMake === "string" ? draft.vehicleMake.trim() : "";
  if (vehicleMake.length < 1 || vehicleMake.length > 40) {
    errors.vehicleMake = "Vehicle make is required (1–40 characters).";
  }

  const vehicleModel = typeof draft.vehicleModel === "string" ? draft.vehicleModel.trim() : "";
  if (vehicleModel.length < 1 || vehicleModel.length > 40) {
    errors.vehicleModel = "Vehicle model is required (1–40 characters).";
  }

  let licensePlate = "";
  if (draft.licensePlate !== undefined && draft.licensePlate !== null) {
    if (typeof draft.licensePlate !== "string") {
      errors.licensePlate = "License plate must be text (0–16 characters).";
    } else {
      licensePlate = draft.licensePlate.trim();
      if (licensePlate.length > 16) {
        errors.licensePlate = "License plate must be 16 characters or fewer.";
      }
    }
  }

  let notes = "";
  if (draft.notes !== undefined && draft.notes !== null) {
    if (typeof draft.notes !== "string") {
      errors.notes = "Notes must be text (0–280 characters).";
    } else {
      notes = draft.notes.trim();
      if (notes.length > 280) {
        errors.notes = "Notes must be 280 characters or fewer.";
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors, sanitized: null };
  }

  const sanitized = {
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
  };
  if (typeof draft.id === "string" && draft.id.trim().length > 0) {
    sanitized.id = draft.id.trim();
  }

  return { valid: true, errors: {}, sanitized };
}

export function detectBayConflict(appointments, candidate, opts = {}) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      message: "Invalid appointment candidate.",
    };
  }

  const date = typeof candidate.date === "string" ? candidate.date.trim() : "";
  const bay = getBayById(candidate.bayId);
  if (!isIsoDate(date) || !bay) {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      message: "Valid date and service bay are required.",
    };
  }

  let durationMin = null;
  if (candidate.serviceId !== undefined && candidate.serviceId !== null) {
    const svc = getServiceById(candidate.serviceId);
    if (!svc) {
      return {
        hasConflict: true,
        reason: "invalid-input",
        conflicts: [],
        message: "Unknown service package.",
      };
    }
    durationMin = svc.durationMin;
  } else if (Number.isInteger(candidate.durationMin) && candidate.durationMin > 0) {
    durationMin = candidate.durationMin;
  } else {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      message: "Valid service package or duration is required.",
    };
  }

  const status = candidate.status ?? "scheduled";
  if (typeof status !== "string" || !ALL_STATUS_SET.has(status)) {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      message: "Unknown appointment status.",
    };
  }

  const startMin = parseStartMin(candidate.startMin);
  if (startMin === null) {
    return {
      hasConflict: true,
      reason: "invalid-input",
      conflicts: [],
      message: "Valid integer start time is required.",
    };
  }

  const hours = getShopHours();
  const candEnd = startMin + durationMin;
  if (startMin < hours.openMin || candEnd > hours.closeMin) {
    return {
      hasConflict: true,
      reason: "out-of-hours",
      conflicts: [],
      message: `Slot must stay within operating hours (${hours.openLabel}–${hours.closeLabel}).`,
    };
  }

  if (startMin % hours.incrementMin !== 0) {
    return {
      hasConflict: true,
      reason: "invalid-increment",
      conflicts: [],
      message: `Start time must be on a ${hours.incrementMin}-minute increment.`,
    };
  }

  // Terminal appointments never reserve a bay slot
  if (!isActiveStatus(status)) {
    return {
      hasConflict: false,
      reason: null,
      conflicts: [],
      message: "",
    };
  }

  const excludeId = opts.excludeId ?? candidate.id ?? null;
  const list = Array.isArray(appointments) ? appointments : [];
  const sameBayActive = list.filter(
    (a) =>
      a &&
      a.id !== excludeId &&
      a.date === date &&
      a.bayId === bay.id &&
      isActiveStatus(a.status),
  );

  if (status === "in-bay") {
    const occupants = sameBayActive.filter((a) => a.status === "in-bay");
    if (occupants.length > 0) {
      return {
        hasConflict: true,
        reason: "bay-occupied",
        conflicts: occupants,
        message: `${bay.name} already has a vehicle in bay (${occupants[0].customerName || occupants[0].id}).`,
      };
    }
  }

  const overlaps = sameBayActive.filter(
    (a) => a.startMin < candEnd && startMin < a.startMin + a.durationMin,
  );
  if (overlaps.length > 0) {
    const first = overlaps[0];
    return {
      hasConflict: true,
      reason: "overlap",
      conflicts: overlaps,
      message: `${bay.name} already has a booking from ${formatMinutes(first.startMin)} to ${formatMinutes(first.startMin + first.durationMin)}.`,
    };
  }

  return {
    hasConflict: false,
    reason: null,
    conflicts: [],
    message: "",
  };
}

export function findNextOpenSlots(
  appointments,
  {
    date,
    bayId = null,
    serviceId,
    preferredStartMin = SHOP_HOURS.openMin,
    excludeId = null,
    status = "scheduled",
    limit = 5,
  } = {},
) {
  if (!isIsoDate(date) || !Number.isInteger(limit) || limit <= 0) {
    return [];
  }
  const service = getServiceById(serviceId);
  if (!service) {
    return [];
  }

  const validStarts = getValidStartTimes(service.durationMin);
  if (validStarts.length === 0) {
    return [];
  }

  const targetStatus =
    typeof status === "string" && ALL_STATUS_SET.has(status) ? status : "scheduled";
  const pref = Number.isFinite(preferredStartMin) ? preferredStartMin : SHOP_HOURS.openMin;
  const requestedBayId = getBayById(bayId) ? bayId : null;
  const allBayIds = getBays().map((b) => b.id);
  const otherBayIds = allBayIds.filter((id) => id !== requestedBayId);

  const startsAtOrAfter = validStarts.filter((m) => m >= pref);
  const startsBefore = validStarts.filter((m) => m < pref);

  const results = [];
  const trySlot = (bId, startMin) => {
    if (results.length >= limit) {
      return;
    }
    const check = detectBayConflict(
      appointments,
      {
        date,
        bayId: bId,
        serviceId: service.id,
        startMin,
        status: targetStatus,
      },
      { excludeId },
    );
    if (!check.hasConflict) {
      results.push({
        date,
        bayId: bId,
        startMin,
        endMin: startMin + service.durationMin,
        sameBay: bId === requestedBayId,
      });
    }
  };

  // Phase 1: requested bayId at valid starts >= preferredStartMin
  if (requestedBayId) {
    for (const startMin of startsAtOrAfter) {
      trySlot(requestedBayId, startMin);
      if (results.length >= limit) return results;
    }
  }

  // Phase 2: remaining bays in Catalog order at valid starts >= preferredStartMin
  for (const startMin of startsAtOrAfter) {
    for (const bId of otherBayIds) {
      trySlot(bId, startMin);
      if (results.length >= limit) return results;
    }
  }

  // Phase 3: requested bayId at valid starts < preferredStartMin
  if (requestedBayId) {
    for (const startMin of startsBefore) {
      trySlot(requestedBayId, startMin);
      if (results.length >= limit) return results;
    }
  }

  // Phase 4: remaining bays in Catalog order at valid starts < preferredStartMin
  for (const startMin of startsBefore) {
    for (const bId of otherBayIds) {
      trySlot(bId, startMin);
      if (results.length >= limit) return results;
    }
  }

  return results;
}

export function findNextOpenSlot(appointments, query = {}) {
  const slots = findNextOpenSlots(appointments, { ...query, limit: 1 });
  return slots[0] ?? null;
}

export function validateScheduleInvariants(appointments) {
  if (!Array.isArray(appointments)) {
    return { valid: false, errors: ["Appointments collection must be an array."] };
  }

  const errors = [];
  const groups = new Map();

  for (const apt of appointments) {
    if (!apt || typeof apt !== "object") {
      errors.push("Appointment entry must be an object.");
      continue;
    }
    if (!isActiveStatus(apt.status)) {
      continue;
    }
    const key = `${apt.date}|${apt.bayId}`;
    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    group.push(apt);
  }

  for (const [key, group] of groups.entries()) {
    const [date, bayId] = key.split("|");
    const inBay = group.filter((a) => a.status === "in-bay");
    if (inBay.length > 1) {
      errors.push(
        `Multiple vehicles in-bay on ${date} in ${bayId}: ${inBay.map((a) => a.id).join(", ")}.`,
      );
    }

    const sorted = [...group].sort((a, b) => a.startMin - b.startMin);
    for (let i = 0; i < sorted.length; i += 1) {
      const a = sorted[i];
      const aEnd = a.startMin + a.durationMin;
      for (let j = i + 1; j < sorted.length; j += 1) {
        const b = sorted[j];
        if (b.startMin < aEnd && a.startMin < b.startMin + b.durationMin) {
          errors.push(
            `Overlapping active bookings on ${date} in ${bayId}: ${a.id} (${a.startMin}..${aEnd}) and ${b.id} (${b.startMin}..${b.startMin + b.durationMin}).`,
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function generateDefaultId() {
  return `apt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function upsertAppointment(appointments, draft, nowIso, opts = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const validation = validateAppointmentInput(draft);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] ?? "Invalid appointment input.";
    return {
      ok: false,
      error: firstError,
      fieldErrors: validation.errors,
    };
  }

  const sanitized = validation.sanitized;
  const existingIndex = sanitized.id
    ? list.findIndex((a) => a.id === sanitized.id)
    : -1;
  const existing = existingIndex !== -1 ? list[existingIndex] : null;

  if (existing && sanitized.status !== existing.status) {
    if (!canTransitionStatus(existing.status, sanitized.status)) {
      return {
        ok: false,
        error: `Cannot transition status from "${existing.status}" to "${sanitized.status}".`,
      };
    }
  }

  const conflict = detectBayConflict(
    list,
    { ...sanitized, id: existing ? existing.id : undefined },
    { excludeId: existing ? existing.id : null },
  );
  if (conflict.hasConflict) {
    return {
      ok: false,
      error: conflict.message,
      conflict,
    };
  }

  const timestamp =
    typeof nowIso === "string" && nowIso.trim().length > 0
      ? nowIso.trim()
      : new Date().toISOString();

  const priceUsd =
    existing &&
    existing.status === "completed" &&
    sanitized.status === "completed" &&
    sanitized.serviceId === existing.serviceId &&
    typeof existing.priceUsd === "number"
      ? existing.priceUsd
      : sanitized.priceUsd;

  const id = existing
    ? existing.id
    : typeof opts.idGenerator === "function"
      ? opts.idGenerator()
      : generateDefaultId();

  const appointment = {
    id,
    date: sanitized.date,
    bayId: sanitized.bayId,
    serviceId: sanitized.serviceId,
    startMin: sanitized.startMin,
    durationMin: sanitized.durationMin,
    priceUsd,
    status: sanitized.status,
    customerName: sanitized.customerName,
    customerPhone: sanitized.customerPhone,
    vehicleYear: sanitized.vehicleYear,
    vehicleMake: sanitized.vehicleMake,
    vehicleModel: sanitized.vehicleModel,
    licensePlate: sanitized.licensePlate,
    notes: sanitized.notes,
    createdAt: existing ? existing.createdAt : timestamp,
    updatedAt: timestamp,
  };

  const nextAppointments =
    existingIndex !== -1
      ? list.map((item, idx) => (idx === existingIndex ? appointment : item))
      : [...list, appointment];

  return {
    ok: true,
    appointments: nextAppointments,
    appointment,
  };
}

export function transitionAppointmentStatus(appointments, id, toStatus, nowIso) {
  const list = Array.isArray(appointments) ? appointments : [];
  const index = list.findIndex((a) => a.id === id);
  if (index === -1) {
    return {
      ok: false,
      reason: "not-found",
      error: "Appointment not found.",
    };
  }

  const existing = list[index];
  if (!canTransitionStatus(existing.status, toStatus)) {
    return {
      ok: false,
      reason: "invalid-transition",
      error: `Cannot move appointment from "${existing.status}" to "${toStatus}".`,
    };
  }

  if (toStatus === "in-bay") {
    const occupant = list.find(
      (a) =>
        a.id !== existing.id &&
        a.date === existing.date &&
        a.bayId === existing.bayId &&
        a.status === "in-bay",
    );
    if (occupant) {
      const bayName = getBayById(existing.bayId)?.name ?? existing.bayId;
      return {
        ok: false,
        reason: "bay-occupied",
        conflict: occupant,
        error: `${bayName} is already occupied by ${occupant.customerName}. Finish or move that vehicle first.`,
      };
    }
  }

  const candidate = { ...existing, status: toStatus };
  const conflict = detectBayConflict(list, candidate, { excludeId: existing.id });
  if (conflict.hasConflict) {
    return {
      ok: false,
      reason: conflict.reason === "bay-occupied" ? "bay-occupied" : "overlap",
      conflict: conflict.conflicts[0] ?? null,
      error: conflict.message,
    };
  }

  const timestamp =
    typeof nowIso === "string" && nowIso.trim().length > 0
      ? nowIso.trim()
      : new Date().toISOString();

  const updated = {
    ...existing,
    status: toStatus,
    updatedAt: timestamp,
  };
  const nextAppointments = list.map((item, idx) => (idx === index ? updated : item));

  return {
    ok: true,
    appointments: nextAppointments,
    appointment: updated,
  };
}

function compareByStartAndId(a, b) {
  if (a.startMin !== b.startMin) return a.startMin - b.startMin;
  return String(a.id).localeCompare(String(b.id));
}

export function getBayBoardSnapshot(appointments, date) {
  const list = (Array.isArray(appointments) ? appointments : []).filter(
    (a) => a && a.date === date,
  );

  return getBays().map((bay) => {
    const bayApts = list.filter((a) => a.bayId === bay.id);
    const activeInBay = bayApts.find((a) => a.status === "in-bay") ?? null;
    const readyList = bayApts.filter((a) => a.status === "ready").sort(compareByStartAndId);
    const waitingQueue = bayApts.filter((a) => a.status === "checked-in").sort(compareByStartAndId);
    const upcomingQueue = bayApts.filter((a) => a.status === "scheduled").sort(compareByStartAndId);
    const completedCount = bayApts.filter((a) => a.status === "completed").length;

    return {
      bay,
      activeInBay,
      readyVehicle: readyList[0] ?? null,
      waitingQueue,
      upcomingQueue,
      completedCount,
      totalCount: bayApts.length,
    };
  });
}

export function computeDailyKpis(appointments, date) {
  const list = (Array.isArray(appointments) ? appointments : []).filter(
    (a) => a && a.date === date,
  );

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

  for (const apt of list) {
    const price = Number.isFinite(apt.priceUsd) ? apt.priceUsd : 0;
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

  const nextOpenSlot = isIsoDate(date)
    ? findNextOpenSlot(appointments, {
        date,
        bayId: null,
        serviceId: SERVICES[0].id,
        preferredStartMin: SHOP_HOURS.openMin,
      })
    : null;

  return {
    date,
    totalBooked: list.length,
    activeCount: scheduledCount + checkedInCount + inBayCount + readyCount,
    scheduledCount,
    checkedInCount,
    inBayCount,
    readyCount,
    completedCount,
    noShowCount,
    cancelledCount,
    baysOccupied: occupiedBays.size,
    totalBays: getBays().length,
    completedRevenueUsd,
    projectedRevenueUsd,
    nextOpenSlot,
  };
}

function compareQueueOrder(a, b) {
  const dateCmp = String(a.date).localeCompare(String(b.date));
  if (dateCmp !== 0) return dateCmp;
  if (a.startMin !== b.startMin) return a.startMin - b.startMin;
  const bayCmp = String(a.bayId).localeCompare(String(b.bayId));
  if (bayCmp !== 0) return bayCmp;
  return String(a.id).localeCompare(String(b.id));
}

export function filterQueue(appointments, criteria = {}) {
  const list = Array.isArray(appointments) ? appointments : [];
  const { date, search = "", bayId = "all", status = "all", serviceId = "all" } = criteria ?? {};

  const query = typeof search === "string" ? search.trim().toLowerCase() : "";
  const queryDigits = query.replace(/\D/g, "");
  const isPhoneLikeQuery = queryDigits.length > 0 && PHONE_CHAR_RE.test(query);

  const filtered = list.filter((apt) => {
    if (!apt || typeof apt !== "object") return false;
    if (date && date !== "all" && apt.date !== date) return false;
    if (bayId && bayId !== "all" && apt.bayId !== bayId) return false;
    if (status && status !== "all" && apt.status !== status) return false;
    if (serviceId && serviceId !== "all" && apt.serviceId !== serviceId) return false;

    if (query.length > 0) {
      const svc = getServiceById(apt.serviceId);
      const vehicleFull = `${apt.vehicleYear ?? ""} ${apt.vehicleMake ?? ""} ${apt.vehicleModel ?? ""}`.trim();
      const phoneDigits = String(apt.customerPhone ?? "").replace(/\D/g, "");
      const haystacks = [
        apt.customerName,
        apt.customerPhone,
        String(apt.vehicleYear ?? ""),
        apt.vehicleMake,
        apt.vehicleModel,
        vehicleFull,
        apt.licensePlate,
        apt.notes,
        svc?.name,
        svc?.shortName,
      ];

      const matchedText = haystacks.some(
        (field) => typeof field === "string" && field.toLowerCase().includes(query),
      );
      const matchedDigits = isPhoneLikeQuery && phoneDigits.includes(queryDigits);
      if (!matchedText && !matchedDigits) {
        return false;
      }
    }

    return true;
  });

  return filtered.sort(compareQueueOrder);
}

function normalizePlate(plate) {
  if (typeof plate !== "string") return "";
  return plate.replace(/[\s-]+/g, "").toUpperCase();
}

function normalizePhoneDigits(phone) {
  if (typeof phone !== "string") return "";
  return phone.replace(/\D/g, "");
}

function normalizeName(name) {
  if (typeof name !== "string") return "";
  return name.trim().toLowerCase();
}

function compareNewestFirst(a, b) {
  const dateCmp = String(b.date).localeCompare(String(a.date));
  if (dateCmp !== 0) return dateCmp;
  if (b.startMin !== a.startMin) return b.startMin - a.startMin;
  return String(b.id).localeCompare(String(a.id));
}

export function getCustomerVehicleHistory(appointments, target) {
  const list = Array.isArray(appointments) ? appointments : [];
  const targetPlate = normalizePlate(target?.licensePlate);
  const targetPhone = normalizePhoneDigits(target?.customerPhone);
  const targetName = normalizeName(target?.customerName);

  const matches = list
    .filter((apt) => {
      if (!apt || typeof apt !== "object") return false;
      if (targetPlate && normalizePlate(apt.licensePlate) === targetPlate) return true;
      if (targetPhone.length >= 7 && normalizePhoneDigits(apt.customerPhone) === targetPhone) {
        return true;
      }
      if (targetName && normalizeName(apt.customerName) === targetName) return true;
      return false;
    })
    .sort(compareNewestFirst);

  const latest = matches[0] ?? null;
  const vehicleSet = new Set();
  const plateSet = new Set();

  for (const apt of matches) {
    const vehicle = `${apt.vehicleYear ?? ""} ${apt.vehicleMake ?? ""} ${apt.vehicleModel ?? ""}`.trim();
    if (vehicle) vehicleSet.add(vehicle);
    if (typeof apt.licensePlate === "string" && apt.licensePlate.trim()) {
      plateSet.add(apt.licensePlate.trim());
    }
  }

  if (vehicleSet.size === 0 && target) {
    const fallbackVehicle = `${target.vehicleYear ?? ""} ${target.vehicleMake ?? ""} ${target.vehicleModel ?? ""}`.trim();
    if (fallbackVehicle) vehicleSet.add(fallbackVehicle);
  }
  if (plateSet.size === 0 && typeof target?.licensePlate === "string" && target.licensePlate.trim()) {
    plateSet.add(target.licensePlate.trim());
  }

  let completedCount = 0;
  let totalSpendUsd = 0;
  for (const apt of matches) {
    if (apt.status === "completed") {
      completedCount += 1;
      totalSpendUsd += Number.isFinite(apt.priceUsd) ? apt.priceUsd : 0;
    }
  }

  return {
    customerName: latest?.customerName ?? target?.customerName ?? "",
    customerPhone: latest?.customerPhone ?? target?.customerPhone ?? "",
    vehicles: Array.from(vehicleSet),
    plates: Array.from(plateSet),
    visitCount: matches.length,
    completedCount,
    totalSpendUsd,
    lastVisitDate: latest?.date ?? null,
    lastServiceId: latest?.serviceId ?? null,
    appointments: matches,
  };
}

export function buildReturnVisitDraft(appointments, target, todayDate) {
  const history = getCustomerVehicleHistory(appointments, target);
  const latest = history.appointments[0] ?? target ?? {};
  const serviceId = getServiceById(latest.serviceId) ? latest.serviceId : SERVICES[0].id;
  const slot = isIsoDate(todayDate)
    ? findNextOpenSlot(appointments, {
        date: todayDate,
        bayId: null,
        serviceId,
        preferredStartMin: SHOP_HOURS.openMin,
      })
    : null;

  return {
    date: todayDate,
    bayId: slot ? slot.bayId : "bay-1",
    serviceId,
    startMin: slot ? slot.startMin : SHOP_HOURS.openMin,
    status: "scheduled",
    customerName: latest.customerName ?? "",
    customerPhone: latest.customerPhone ?? "",
    vehicleYear: latest.vehicleYear ?? "",
    vehicleMake: latest.vehicleMake ?? "",
    vehicleModel: latest.vehicleModel ?? "",
    licensePlate: latest.licensePlate ?? "",
    notes: "",
  };
}
