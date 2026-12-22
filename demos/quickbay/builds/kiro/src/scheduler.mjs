// Scheduler: deterministic appointment engine. Pure, DOM-free, no clock reads except the default ID generator.
import {
  getBays,
  getBayById,
  getServiceById,
  getServices,
  getShopHours,
  getValidStartTimes,
  isValidIsoDate,
} from "./catalog.mjs";

export const ACTIVE_STATUSES = Object.freeze(["scheduled", "checked-in", "in-bay", "ready"]);
export const TERMINAL_STATUSES = Object.freeze(["completed", "no-show", "cancelled"]);
export const ALL_STATUSES = Object.freeze([...ACTIVE_STATUSES, ...TERMINAL_STATUSES]);

export const ALLOWED_TRANSITIONS = Object.freeze({
  scheduled: Object.freeze(["checked-in", "no-show", "cancelled"]),
  "checked-in": Object.freeze(["in-bay", "scheduled", "no-show", "cancelled"]),
  "in-bay": Object.freeze(["ready", "checked-in", "cancelled"]),
  ready: Object.freeze(["completed", "in-bay"]),
  completed: Object.freeze([]),
  "no-show": Object.freeze([]),
  cancelled: Object.freeze([]),
});

const PRIMARY_NEXT = Object.freeze({
  scheduled: "checked-in",
  "checked-in": "in-bay",
  "in-bay": "ready",
  ready: "completed",
});

const PHONE_RE = /^[0-9+().\-\s]+$/;

export function isActiveStatus(status) { return ACTIVE_STATUSES.includes(status); }

export function getNextPrimaryStatus(status) { return PRIMARY_NEXT[status] || null; }

export function canTransitionStatus(fromStatus, toStatus) {
  const allowed = Object.hasOwn(ALLOWED_TRANSITIONS, fromStatus) ? ALLOWED_TRANSITIONS[fromStatus] : null;
  return Boolean(allowed && allowed.includes(toStatus));
}

function digitsOf(value) { return String(value ?? "").replace(/\D/g, ""); }
function normalizePlate(value) { return String(value ?? "").toUpperCase().replace(/[\s-]/g, ""); }
function endOf(a) { return a.startMin + a.durationMin; }
function overlaps(a, b) { return a.startMin < endOf(b) && b.startMin < endOf(a); }

function isLen(value, min, max) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

export function validateAppointmentInput(draft) {
  const errors = [];
  if (!draft || typeof draft !== "object") return { valid: false, errors: ["Appointment details are required."] };
  const service = getServiceById(draft.serviceId);
  const hours = getShopHours();
  if (!isValidIsoDate(draft.date)) errors.push("Date must be a valid YYYY-MM-DD date.");
  if (!getBayById(draft.bayId)) errors.push("Choose a valid service bay.");
  if (!service) errors.push("Choose a valid service package.");
  if (!Number.isInteger(draft.startMin)) {
    errors.push("Choose a start time.");
  } else {
    if (draft.startMin % hours.incrementMin !== 0) errors.push("Start time must fall on a 15-minute increment.");
    if (draft.startMin < hours.openMin) errors.push("Start time is before opening (8:00 AM).");
    if (service && draft.startMin + service.durationMin > hours.closeMin) {
      errors.push("Service must finish by closing (5:30 PM).");
    }
  }
  if (!isLen(draft.customerName, 1, 80)) errors.push("Customer name is required (1 to 80 characters).");
  const phone = typeof draft.customerPhone === "string" ? draft.customerPhone.trim() : "";
  if (phone.length < 7 || phone.length > 20 || !PHONE_RE.test(phone) || digitsOf(phone).length < 7) {
    errors.push("Phone must be 7 to 20 characters with at least 7 digits.");
  }
  if (!Number.isInteger(draft.vehicleYear) || draft.vehicleYear < 1950 || draft.vehicleYear > 2035) {
    errors.push("Vehicle year must be a whole number from 1950 to 2035.");
  }
  if (!isLen(draft.vehicleMake, 1, 40)) errors.push("Vehicle make is required (1 to 40 characters).");
  if (!isLen(draft.vehicleModel, 1, 40)) errors.push("Vehicle model is required (1 to 40 characters).");
  if (draft.licensePlate != null && (typeof draft.licensePlate !== "string" || draft.licensePlate.trim().length > 16)) {
    errors.push("License plate must be 16 characters or fewer.");
  }
  if (draft.notes != null && (typeof draft.notes !== "string" || draft.notes.length > 280)) {
    errors.push("Notes must be 280 characters or fewer.");
  }
  if (draft.status != null && !ALL_STATUSES.includes(draft.status)) errors.push("Status is not recognized.");
  return { valid: errors.length === 0, errors };
}

function conflictResult(reason, message, conflicts = []) {
  return { hasConflict: true, reason, conflicts, message };
}

export function detectBayConflict(appointments, candidate, opts = {}) {
  const none = { hasConflict: false, reason: null, conflicts: [], message: "" };
  const hours = getShopHours();
  if (!candidate || !isValidIsoDate(candidate.date) || !getBayById(candidate.bayId) || !Number.isInteger(candidate.startMin)) {
    return conflictResult("invalid-input", "Choose a date, bay, and start time.");
  }
  const service = getServiceById(candidate.serviceId);
  const durationMin = Number.isFinite(candidate.durationMin) && candidate.durationMin > 0
    ? candidate.durationMin
    : service?.durationMin;
  if (!durationMin) return conflictResult("invalid-input", "Choose a service package.");
  if (candidate.startMin % hours.incrementMin !== 0) {
    return conflictResult("invalid-increment", "Start time must fall on a 15-minute increment.");
  }
  if (candidate.startMin < hours.openMin || candidate.startMin + durationMin > hours.closeMin) {
    return conflictResult("out-of-hours", "That time falls outside shop hours (8:00 AM to 5:30 PM).");
  }
  const status = candidate.status || "scheduled";
  if (!isActiveStatus(status)) return none;
  const excludeId = opts.excludeId ?? candidate.id;
  const slot = { startMin: candidate.startMin, durationMin };
  const peers = appointments.filter(
    (a) => a.id !== excludeId && a.date === candidate.date && a.bayId === candidate.bayId && isActiveStatus(a.status),
  );
  if (status === "in-bay") {
    const occupant = peers.find((a) => a.status === "in-bay");
    if (occupant) {
      return conflictResult(
        "bay-occupied",
        `${getBayById(candidate.bayId).name} is occupied by ${occupant.customerName}'s vehicle.`,
        [occupant],
      );
    }
  }
  const hits = peers.filter((a) => overlaps(slot, a));
  if (hits.length) {
    return conflictResult(
      "overlap",
      `${getBayById(candidate.bayId).name} is already booked for ${hits[0].customerName} during that time.`,
      hits,
    );
  }
  return none;
}

function slotDuration(query) {
  if (Number.isFinite(query.durationMin) && query.durationMin > 0) return query.durationMin;
  return getServiceById(query.serviceId)?.durationMin ?? null;
}

function firstOpenInBay(appointments, query, bayId, fromMin, toMinExclusive, durationMin) {
  for (const startMin of getValidStartTimes(durationMin)) {
    if (startMin < fromMin || startMin >= toMinExclusive) continue;
    const res = detectBayConflict(
      appointments,
      { date: query.date, bayId, startMin, durationMin, status: "scheduled" },
      { excludeId: query.excludeId },
    );
    if (!res.hasConflict) return startMin;
  }
  return null;
}

export function findNextOpenSlots(appointments, query) {
  const durationMin = slotDuration(query || {});
  if (!durationMin || !isValidIsoDate(query.date)) return [];
  const preferred = Number.isFinite(query.preferredStartMin) ? query.preferredStartMin : getShopHours().openMin;
  const bays = getBays();
  const ordered = [
    ...bays.filter((b) => b.id === query.bayId),
    ...bays.filter((b) => b.id !== query.bayId),
  ];
  const out = [];
  for (const bay of ordered) {
    let start = firstOpenInBay(appointments, query, bay.id, preferred, Infinity, durationMin);
    if (start == null) start = firstOpenInBay(appointments, query, bay.id, 0, preferred, durationMin);
    if (start != null) {
      out.push({ date: query.date, bayId: bay.id, startMin: start, endMin: start + durationMin, sameBay: bay.id === query.bayId });
    }
  }
  return out;
}

export function findNextOpenSlot(appointments, query) {
  const durationMin = slotDuration(query || {});
  if (!durationMin || !query || !isValidIsoDate(query.date)) return null;
  const preferred = Number.isFinite(query.preferredStartMin) ? query.preferredStartMin : getShopHours().openMin;
  const bays = getBays();
  const ordered = [
    ...bays.filter((b) => b.id === query.bayId),
    ...bays.filter((b) => b.id !== query.bayId),
  ];
  const make = (bayId, start) => ({ date: query.date, bayId, startMin: start, endMin: start + durationMin, sameBay: bayId === query.bayId });
  for (const bay of ordered) {
    const s = firstOpenInBay(appointments, query, bay.id, preferred, Infinity, durationMin);
    if (s != null) return make(bay.id, s);
  }
  for (const bay of ordered) {
    const s = firstOpenInBay(appointments, query, bay.id, 0, preferred, durationMin);
    if (s != null) return make(bay.id, s);
  }
  return null;
}

export function validateScheduleInvariants(appointments) {
  const errors = [];
  const active = appointments.filter((a) => isActiveStatus(a.status));
  const groups = new Map();
  for (const a of active) {
    const key = `${a.date}|${a.bayId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => a.startMin - b.startMin || String(a.id).localeCompare(String(b.id)));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (overlaps(sorted[i], sorted[j])) {
          errors.push(`Overlapping active bookings on ${key.replace("|", " in ")}: ${sorted[i].id} and ${sorted[j].id}.`);
        }
      }
    }
    const inBay = list.filter((a) => a.status === "in-bay");
    if (inBay.length > 1) errors.push(`More than one in-bay vehicle on ${key.replace("|", " in ")}.`);
  }
  return { valid: errors.length === 0, errors };
}

function defaultId() {
  return `apt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function transitionAppointmentStatus(appointments, id, toStatus, nowIso) {
  const current = appointments.find((a) => a.id === id);
  if (!current) return { ok: false, reason: "not-found", error: "Appointment not found." };
  if (!canTransitionStatus(current.status, toStatus)) {
    return { ok: false, reason: "invalid-transition", error: `Cannot move from ${current.status} to ${toStatus}.` };
  }
  if (toStatus === "in-bay") {
    const occupant = appointments.find(
      (a) => a.id !== id && a.date === current.date && a.bayId === current.bayId && a.status === "in-bay",
    );
    if (occupant) {
      return {
        ok: false,
        reason: "bay-occupied",
        conflict: occupant,
        error: `${getBayById(current.bayId).name} is occupied by ${occupant.customerName}.`,
      };
    }
  }
  const appointment = { ...current, status: toStatus, updatedAt: nowIso || current.updatedAt };
  return { ok: true, appointments: appointments.map((a) => (a.id === id ? appointment : a)), appointment };
}

function cleanDraft(draft) {
  return {
    ...draft,
    customerName: String(draft.customerName ?? "").trim(),
    customerPhone: String(draft.customerPhone ?? "").trim(),
    vehicleMake: String(draft.vehicleMake ?? "").trim(),
    vehicleModel: String(draft.vehicleModel ?? "").trim(),
    licensePlate: String(draft.licensePlate ?? "").trim(),
    notes: String(draft.notes ?? ""),
  };
}

export function upsertAppointment(appointments, draft, nowIso, opts = {}) {
  const check = validateAppointmentInput(draft);
  if (!check.valid) return { ok: false, error: check.errors[0], errors: check.errors, conflict: null };
  const d = cleanDraft(draft);
  const existing = d.id ? appointments.find((a) => a.id === d.id) : null;
  const status = d.status || existing?.status || "scheduled";
  if (existing && status !== existing.status && !canTransitionStatus(existing.status, status)) {
    return { ok: false, error: `Cannot move from ${existing.status} to ${status}.`, conflict: null };
  }
  const service = getServiceById(d.serviceId);
  const durationMin = service.durationMin;
  const conflict = detectBayConflict(
    appointments,
    { id: existing?.id, date: d.date, bayId: d.bayId, serviceId: d.serviceId, startMin: d.startMin, durationMin, status },
    { excludeId: existing?.id },
  );
  if (conflict.hasConflict) return { ok: false, error: conflict.message, conflict };
  const now = nowIso || new Date().toISOString();
  const keepPrice = existing && existing.status === "completed" && existing.serviceId === d.serviceId;
  const appointment = {
    id: existing ? existing.id : (opts.idGenerator || defaultId)(),
    date: d.date,
    bayId: d.bayId,
    serviceId: d.serviceId,
    startMin: d.startMin,
    durationMin,
    priceUsd: keepPrice ? existing.priceUsd : service.priceUsd,
    status,
    customerName: d.customerName,
    customerPhone: d.customerPhone,
    vehicleYear: d.vehicleYear,
    vehicleMake: d.vehicleMake,
    vehicleModel: d.vehicleModel,
    licensePlate: d.licensePlate,
    notes: d.notes,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  const list = existing ? appointments.map((a) => (a.id === existing.id ? appointment : a)) : [...appointments, appointment];
  return { ok: true, appointments: list, appointment };
}

function compareAppointments(a, b) {
  return (
    String(a.date).localeCompare(String(b.date)) ||
    a.startMin - b.startMin ||
    String(a.bayId).localeCompare(String(b.bayId)) ||
    String(a.id).localeCompare(String(b.id))
  );
}

export function getBayBoardSnapshot(appointments, date) {
  const day = appointments.filter((a) => a.date === date);
  return getBays().map((bay) => {
    const mine = day.filter((a) => a.bayId === bay.id).sort(compareAppointments);
    return {
      bay,
      activeInBay: mine.find((a) => a.status === "in-bay") || null,
      readyVehicle: mine.find((a) => a.status === "ready") || null,
      waitingQueue: mine.filter((a) => a.status === "checked-in"),
      upcomingQueue: mine.filter((a) => a.status === "scheduled"),
      completedCount: mine.filter((a) => a.status === "completed").length,
      totalCount: mine.length,
    };
  });
}

export function computeDailyKpis(appointments, date, opts = {}) {
  const day = appointments.filter((a) => a.date === date);
  const count = (s) => day.filter((a) => a.status === s).length;
  const sum = (list) => list.reduce((t, a) => t + (a.priceUsd || 0), 0);
  const inBayBays = new Set(day.filter((a) => a.status === "in-bay").map((a) => a.bayId));
  const shortest = Math.min(...getServices().map((x) => x.durationMin));
  const nowMin = Number.isFinite(opts.nowMin) ? Math.ceil(opts.nowMin / 15) * 15 : getShopHours().openMin;
  return {
    date,
    totalBooked: day.length,
    activeCount: day.filter((a) => isActiveStatus(a.status)).length,
    scheduledCount: count("scheduled"),
    checkedInCount: count("checked-in"),
    inBayCount: count("in-bay"),
    readyCount: count("ready"),
    completedCount: count("completed"),
    noShowCount: count("no-show"),
    cancelledCount: count("cancelled"),
    baysOccupied: inBayBays.size,
    totalBays: getBays().length,
    completedRevenueUsd: sum(day.filter((a) => a.status === "completed")),
    projectedRevenueUsd: sum(day.filter((a) => a.status !== "no-show" && a.status !== "cancelled")),
    nextOpenSlot: isValidIsoDate(date)
      ? findNextOpenSlot(appointments, { date, durationMin: shortest, preferredStartMin: Math.max(nowMin, getShopHours().openMin) })
      : null,
  };
}

export function filterQueue(appointments, criteria = {}) {
  const date = criteria.date && criteria.date !== "all" ? criteria.date : null;
  const search = String(criteria.search ?? "").trim().toLowerCase();
  const searchDigits = digitsOf(search);
  const bayId = criteria.bayId || "all";
  const status = criteria.status || "all";
  const serviceId = criteria.serviceId || "all";
  return appointments
    .filter((a) => {
      if (date && a.date !== date) return false;
      if (bayId !== "all" && a.bayId !== bayId) return false;
      if (status !== "all" && a.status !== status) return false;
      if (serviceId !== "all" && a.serviceId !== serviceId) return false;
      if (!search) return true;
      const vehicle = `${a.vehicleYear} ${a.vehicleMake} ${a.vehicleModel}`;
      const hay = [
        a.customerName, a.customerPhone, String(a.vehicleYear), a.vehicleMake, a.vehicleModel,
        vehicle, a.licensePlate, a.notes, getServiceById(a.serviceId)?.name,
      ].map((v) => String(v ?? "").toLowerCase());
      if (hay.some((h) => h.includes(search))) return true;
      return searchDigits.length > 0 && digitsOf(a.customerPhone).includes(searchDigits);
    })
    .sort(compareAppointments);
}

export function getCustomerVehicleHistory(appointments, target = {}) {
  const plate = normalizePlate(target.licensePlate);
  const phone = digitsOf(target.customerPhone);
  const name = String(target.customerName ?? "").trim().toLowerCase();
  const matches = appointments
    .filter((a) => {
      if (plate && normalizePlate(a.licensePlate) === plate) return true;
      if (phone.length >= 7 && digitsOf(a.customerPhone) === phone) return true;
      return name !== "" && String(a.customerName).trim().toLowerCase() === name;
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.startMin - a.startMin);
  const completed = matches.filter((a) => a.status === "completed");
  const vehicles = [...new Set(matches.map((a) => `${a.vehicleYear} ${a.vehicleMake} ${a.vehicleModel}`))];
  const lead = matches[0];
  return {
    customerName: lead?.customerName ?? String(target.customerName ?? ""),
    customerPhone: lead?.customerPhone ?? String(target.customerPhone ?? ""),
    vehicles,
    visitCount: matches.length,
    completedCount: completed.length,
    totalSpendUsd: completed.reduce((t, a) => t + (a.priceUsd || 0), 0),
    lastVisitDate: completed[0]?.date ?? null,
    lastServiceId: (completed[0] ?? lead)?.serviceId ?? null,
    appointments: matches,
  };
}

export function buildReturnVisitDraft(appointments, target, todayDate) {
  const history = getCustomerVehicleHistory(appointments, target);
  const recent = history.appointments.find((a) => a.status === "completed") || history.appointments[0] || target;
  const serviceId = getServiceById(recent?.serviceId) ? recent.serviceId : "conventional-oil";
  const slot = findNextOpenSlot(appointments, { date: todayDate, bayId: recent?.bayId, serviceId });
  return {
    date: todayDate,
    bayId: slot?.bayId ?? recent?.bayId ?? getBays()[0].id,
    serviceId,
    startMin: slot?.startMin ?? getShopHours().openMin,
    status: "scheduled",
    customerName: recent?.customerName ?? "",
    customerPhone: recent?.customerPhone ?? "",
    vehicleYear: recent?.vehicleYear ?? null,
    vehicleMake: recent?.vehicleMake ?? "",
    vehicleModel: recent?.vehicleModel ?? "",
    licensePlate: recent?.licensePlate ?? "",
    notes: "",
  };
}
