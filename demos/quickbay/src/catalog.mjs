/**
 * QuickBay Auto Service — Catalog (Seam S1)
 * Canonical shop configuration, operating-window rules, date/time utilities,
 * and deterministic sample-day seed generator anchored to local today.
 */

function deepFreeze(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

export const SHOP_META = deepFreeze({
  name: "QuickBay Auto Service",
  tagline: "3-Bay Oil Change & Express Maintenance Admin",
  license: "MIT",
  subpath: "/demos/quickbay/",
});

export const SHOP_HOURS = deepFreeze({
  openMin: 480,
  closeMin: 1050,
  openLabel: "08:00",
  closeLabel: "17:30",
  incrementMin: 15,
});

export const BAYS = deepFreeze([
  {
    id: "bay-1",
    number: 1,
    name: "Bay 1",
    specialty: "Express Oil",
    technician: "Marcus Reid",
  },
  {
    id: "bay-2",
    number: 2,
    name: "Bay 2",
    specialty: "Full Synthetic & Filter",
    technician: "Elena Vance",
  },
  {
    id: "bay-3",
    number: 3,
    name: "Bay 3",
    specialty: "Multi-Point & Fluids",
    technician: "Devon Brooks",
  },
]);

export const SERVICES = deepFreeze([
  {
    id: "conventional-oil",
    name: "Conventional Oil Change",
    shortName: "Conventional",
    durationMin: 25,
    priceUsd: 49,
    description: "Conventional motor oil change, standard filter replacement, and fluid top-off.",
  },
  {
    id: "full-synthetic",
    name: "Full Synthetic Oil Change",
    shortName: "Full Synthetic",
    durationMin: 30,
    priceUsd: 89,
    description: "Full synthetic oil change, OEM-grade filter, and 18-point safety inspection.",
  },
  {
    id: "high-mileage",
    name: "High-Mileage Oil Change",
    shortName: "High-Mileage",
    durationMin: 30,
    priceUsd: 74,
    description: "High-mileage synthetic blend with seal conditioners and oil filter replacement.",
  },
  {
    id: "diesel-oil",
    name: "Diesel Oil & Filter",
    shortName: "Diesel Oil",
    durationMin: 45,
    priceUsd: 129,
    description: "Heavy-duty diesel oil service, high-capacity filter, and fuel-water separator check.",
  },
  {
    id: "oil-tire-bundle",
    name: "Oil + Tire Rotation Bundle",
    shortName: "Oil + Tire",
    durationMin: 45,
    priceUsd: 119,
    description: "Full synthetic oil change paired with four-wheel tire rotation and pressure set.",
  },
]);

export const SERVICE_PACKAGES = SERVICES;

export const ACTIVE_STATUSES = deepFreeze([
  "scheduled",
  "checked-in",
  "in-bay",
  "ready",
]);

export const TERMINAL_STATUSES = deepFreeze([
  "completed",
  "no-show",
  "cancelled",
]);

export const ALL_STATUSES = deepFreeze([
  "scheduled",
  "checked-in",
  "in-bay",
  "ready",
  "completed",
  "no-show",
  "cancelled",
]);

export const APPOINTMENT_STATUSES = ALL_STATUSES;

const BAY_BY_ID = new Map(BAYS.map((bay) => [bay.id, bay]));
const SERVICE_BY_ID = new Map(SERVICES.map((svc) => [svc.id, svc]));
const VALID_BAY_IDS = deepFreeze(BAYS.map((bay) => bay.id));
const VALID_SERVICE_IDS = deepFreeze(SERVICES.map((svc) => svc.id));

export function getShopMeta() {
  return SHOP_META;
}

export function getBays() {
  return BAYS;
}

export function getBayById(id) {
  if (typeof id !== "string") return null;
  return BAY_BY_ID.get(id) ?? null;
}

export function getValidBayIds() {
  return VALID_BAY_IDS;
}

export function getServices() {
  return SERVICES;
}

export function getServiceById(id) {
  if (typeof id !== "string") return null;
  return SERVICE_BY_ID.get(id) ?? null;
}

export function getPackageById(id) {
  return getServiceById(id);
}

export function getValidServiceIds() {
  return VALID_SERVICE_IDS;
}

export function getShopHours() {
  return SHOP_HOURS;
}

/**
 * Returns valid integer start-time minutes in 15-min increments inside [480, 1050 - durationMin].
 */
export function getValidStartTimes(durationMin) {
  if (typeof durationMin !== "number" || !Number.isFinite(durationMin) || durationMin <= 0) {
    return [];
  }
  const slots = [];
  for (let min = SHOP_HOURS.openMin; min + durationMin <= SHOP_HOURS.closeMin; min += SHOP_HOURS.incrementMin) {
    slots.push(min);
  }
  return slots;
}

export function getStartTimeSlots(durationMin) {
  return getValidStartTimes(durationMin);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

/**
 * Strictly parses a YYYY-MM-DD string, rejecting non-calendar dates such as 2026-02-29.
 */
export function parseIsoDate(isoDate) {
  if (typeof isoDate !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Formats a Date instance using its local calendar year, month, and day as YYYY-MM-DD.
 */
export function getLocalIsoDate(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError("Expected a valid Date instance.");
  }
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a YYYY-MM-DD calendar date by integer deltaDays using UTC calendar arithmetic (DST-safe).
 */
export function shiftIsoDate(isoDate, deltaDays) {
  const parts = parseIsoDate(isoDate);
  if (!parts) {
    throw new RangeError(`Invalid ISO date "${String(isoDate)}". Expected YYYY-MM-DD.`);
  }
  if (typeof deltaDays !== "number" || !Number.isInteger(deltaDays)) {
    throw new RangeError(`deltaDays must be an integer, received ${String(deltaDays)}.`);
  }
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  const year = String(shifted.getUTCFullYear()).padStart(4, "0");
  const month = pad2(shifted.getUTCMonth() + 1);
  const day = pad2(shifted.getUTCDate());
  return `${year}-${month}-${day}`;
}

function assertValidMinutes(min) {
  if (typeof min !== "number" || !Number.isInteger(min) || min < 0 || min >= 1440) {
    throw new RangeError(`Minutes must be an integer between 0 and 1439, received ${String(min)}.`);
  }
}

/**
 * Converts integer minutes from midnight to 12-hour display label (e.g., "8:00 AM", "12:15 PM", "5:30 PM").
 */
export function formatMinutes(min) {
  assertValidMinutes(min);
  const hours24 = Math.floor(min / 60);
  const mins = min % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${pad2(mins)} ${period}`;
}

export function formatTimeMin(min) {
  return formatMinutes(min);
}

/**
 * Converts integer minutes from midnight to zero-padded 24-hour string (e.g., "08:00", "17:30").
 */
export function formatTime24(min) {
  assertValidMinutes(min);
  const hours24 = Math.floor(min / 60);
  const mins = min % 60;
  return `${pad2(hours24)}:${pad2(mins)}`;
}

const SAMPLE_TEMPLATES = deepFreeze([
  // --- Today: Bay 1 (Express Oil — Marcus Reid) ---
  {
    id: "apt-seed-01",
    dayOffset: 0,
    bayId: "bay-1",
    serviceId: "conventional-oil",
    startMin: 480,
    status: "completed",
    customerName: "Maya Lin",
    customerPhone: "(555) 234-8812",
    vehicleYear: 2021,
    vehicleMake: "Honda",
    vehicleModel: "Civic",
    licensePlate: "7KLM412",
    notes: "Regular 5k-mile express service. Cabin filter checked OK.",
  },
  {
    id: "apt-seed-02",
    dayOffset: 0,
    bayId: "bay-1",
    serviceId: "high-mileage",
    startMin: 525,
    status: "ready",
    customerName: "Carlos Mendez",
    customerPhone: "(555) 319-4402",
    vehicleYear: 2016,
    vehicleMake: "Toyota",
    vehicleModel: "Camry",
    licensePlate: "5TRD889",
    notes: "Waiting in lobby; topped off washer fluid and set tires to 34 PSI.",
  },
  {
    id: "apt-seed-03",
    dayOffset: 0,
    bayId: "bay-1",
    serviceId: "conventional-oil",
    startMin: 570,
    status: "in-bay",
    customerName: "Priya Patel",
    customerPhone: "(555) 402-7731",
    vehicleYear: 2020,
    vehicleMake: "Subaru",
    vehicleModel: "Impreza",
    licensePlate: "8SUB204",
    notes: "Customer requested wiper blade check while on lift.",
  },
  {
    id: "apt-seed-04",
    dayOffset: 0,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 615,
    status: "checked-in",
    customerName: "David Kowalski",
    customerPhone: "(555) 618-2950",
    vehicleYear: 2022,
    vehicleMake: "Mazda",
    vehicleModel: "CX-5",
    licensePlate: "4MZD719",
    notes: "Keys on counter hook #4; prefers 0W-20 full synthetic.",
  },
  {
    id: "apt-seed-05",
    dayOffset: 0,
    bayId: "bay-1",
    serviceId: "conventional-oil",
    startMin: 690,
    status: "scheduled",
    customerName: "Hannah Brooks",
    customerPhone: "(555) 745-1180",
    vehicleYear: 2019,
    vehicleMake: "Hyundai",
    vehicleModel: "Elantra",
    licensePlate: "9ELN330",
    notes: "Phone booking; dropping off before lunch.",
  },
  {
    id: "apt-seed-06",
    dayOffset: 0,
    bayId: "bay-1",
    serviceId: "high-mileage",
    startMin: 780,
    status: "no-show",
    customerName: "Trevor Walsh",
    customerPhone: "(555) 890-3341",
    vehicleYear: 2014,
    vehicleMake: "Ford",
    vehicleModel: "Focus",
    licensePlate: "2FCS105",
    notes: "No answer on reminder call 15 min past slot.",
  },

  // --- Today: Bay 2 (Full Synthetic & Filter — Elena Vance) ---
  {
    id: "apt-seed-07",
    dayOffset: 0,
    bayId: "bay-2",
    serviceId: "full-synthetic",
    startMin: 495,
    status: "completed",
    customerName: "Jordan Vance-Kim",
    customerPhone: "(555) 512-9044",
    vehicleYear: 2023,
    vehicleMake: "Toyota",
    vehicleModel: "RAV4",
    licensePlate: "6RAV901",
    notes: "Reset maintenance reminder light; next service due at 30k.",
  },
  {
    id: "apt-seed-08",
    dayOffset: 0,
    bayId: "bay-2",
    serviceId: "diesel-oil",
    startMin: 555,
    status: "in-bay",
    customerName: "Robert Alvarez",
    customerPhone: "(555) 667-2189",
    vehicleYear: 2021,
    vehicleMake: "Ford",
    vehicleModel: "F-250",
    licensePlate: "8DSL442",
    notes: "6.7L Power Stroke; draining fuel-water separator per customer request.",
  },
  {
    id: "apt-seed-09",
    dayOffset: 0,
    bayId: "bay-2",
    serviceId: "full-synthetic",
    startMin: 630,
    status: "checked-in",
    customerName: "Chloe Nguyen",
    customerPhone: "(555) 289-6503",
    vehicleYear: 2022,
    vehicleMake: "BMW",
    vehicleModel: "X3",
    licensePlate: "3BMW558",
    notes: "Arrived early; waiting at counter for Bay 2 opening.",
  },
  {
    id: "apt-seed-10",
    dayOffset: 0,
    bayId: "bay-2",
    serviceId: "oil-tire-bundle",
    startMin: 840,
    status: "scheduled",
    customerName: "Samuel Okafor",
    customerPhone: "(555) 774-5209",
    vehicleYear: 2020,
    vehicleMake: "Kia",
    vehicleModel: "Telluride",
    licensePlate: "5KIA774",
    notes: "Wheel lock key is inside the glove box.",
  },

  // --- Today: Bay 3 (Multi-Point & Fluids — Devon Brooks) ---
  {
    id: "apt-seed-11",
    dayOffset: 0,
    bayId: "bay-3",
    serviceId: "oil-tire-bundle",
    startMin: 510,
    status: "completed",
    customerName: "Alicia Gomez",
    customerPhone: "(555) 431-9820",
    vehicleYear: 2019,
    vehicleMake: "Subaru",
    vehicleModel: "Outback",
    licensePlate: "9OBK612",
    notes: "Rotated all four tires; tread depth 7/32 across all corners.",
  },
  {
    id: "apt-seed-12",
    dayOffset: 0,
    bayId: "bay-3",
    serviceId: "high-mileage",
    startMin: 585,
    status: "checked-in",
    customerName: "Marcus Sterling",
    customerPhone: "(555) 903-1477",
    vehicleYear: 2017,
    vehicleMake: "Honda",
    vehicleModel: "CR-V",
    licensePlate: "4CRV823",
    notes: "Ready to roll into Bay 3; returning customer requesting coolant check.",
  },
  {
    id: "apt-seed-13",
    dayOffset: 0,
    bayId: "bay-3",
    serviceId: "diesel-oil",
    startMin: 660,
    status: "scheduled",
    customerName: "Evelyn Park",
    customerPhone: "(555) 358-4920",
    vehicleYear: 2022,
    vehicleMake: "RAM",
    vehicleModel: "2500",
    licensePlate: "7RAM310",
    notes: "Commercial fleet vehicle; needs printed inspection checklist.",
  },
  {
    id: "apt-seed-14",
    dayOffset: 0,
    bayId: "bay-3",
    serviceId: "full-synthetic",
    startMin: 810,
    status: "cancelled",
    customerName: "Derek Foster",
    customerPhone: "(555) 812-6049",
    vehicleYear: 2018,
    vehicleMake: "Chevrolet",
    vehicleModel: "Malibu",
    licensePlate: "1MLB290",
    notes: "Customer called to reschedule for next week.",
  },

  // --- Historical completed visits for returning customers ---
  {
    id: "apt-seed-15",
    dayOffset: -42,
    bayId: "bay-1",
    serviceId: "conventional-oil",
    startMin: 540,
    status: "completed",
    customerName: "Maya Lin",
    customerPhone: "(555) 234-8812",
    vehicleYear: 2021,
    vehicleMake: "Honda",
    vehicleModel: "Civic",
    licensePlate: "7KLM412",
    notes: "Prior express oil service; zero leaks noted.",
  },
  {
    id: "apt-seed-16",
    dayOffset: -85,
    bayId: "bay-2",
    serviceId: "full-synthetic",
    startMin: 600,
    status: "completed",
    customerName: "Maya Lin",
    customerPhone: "(555) 234-8812",
    vehicleYear: 2021,
    vehicleMake: "Honda",
    vehicleModel: "Civic",
    licensePlate: "7KLM412",
    notes: "Winter synthetic service and battery load test passed.",
  },
  {
    id: "apt-seed-17",
    dayOffset: -42,
    bayId: "bay-1",
    serviceId: "high-mileage",
    startMin: 660,
    status: "completed",
    customerName: "Carlos Mendez",
    customerPhone: "(555) 319-4402",
    vehicleYear: 2016,
    vehicleMake: "Toyota",
    vehicleModel: "Camry",
    licensePlate: "5TRD889",
    notes: "Switched to high-mileage blend at 85k miles.",
  },
  {
    id: "apt-seed-18",
    dayOffset: -85,
    bayId: "bay-2",
    serviceId: "diesel-oil",
    startMin: 780,
    status: "completed",
    customerName: "Robert Alvarez",
    customerPhone: "(555) 667-2189",
    vehicleYear: 2021,
    vehicleMake: "Ford",
    vehicleModel: "F-250",
    licensePlate: "8DSL442",
    notes: "Routine 7,500-mile diesel service and air filter inspection.",
  },
  {
    id: "apt-seed-19",
    dayOffset: -110,
    bayId: "bay-3",
    serviceId: "oil-tire-bundle",
    startMin: 570,
    status: "completed",
    customerName: "Marcus Sterling",
    customerPhone: "(555) 903-1477",
    vehicleYear: 2017,
    vehicleMake: "Honda",
    vehicleModel: "CR-V",
    licensePlate: "4CRV823",
    notes: "Oil + rotation bundle; advised watching rear brake pads next visit.",
  },

  // --- Tomorrow upcoming bookings ---
  {
    id: "apt-seed-20",
    dayOffset: 1,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 510,
    status: "scheduled",
    customerName: "Jordan Vance-Kim",
    customerPhone: "(555) 512-9044",
    vehicleYear: 2023,
    vehicleMake: "Toyota",
    vehicleModel: "RAV4",
    licensePlate: "6RAV901",
    notes: "Spouse's follow-up inspection and wiper refill.",
  },
  {
    id: "apt-seed-21",
    dayOffset: 1,
    bayId: "bay-2",
    serviceId: "oil-tire-bundle",
    startMin: 540,
    status: "scheduled",
    customerName: "Nadia Khoury",
    customerPhone: "(555) 419-7832",
    vehicleYear: 2021,
    vehicleMake: "Volvo",
    vehicleModel: "XC60",
    licensePlate: "6VLV512",
    notes: "First visit; booked synthetic oil + four-wheel rotation.",
  },
  {
    id: "apt-seed-22",
    dayOffset: 1,
    bayId: "bay-3",
    serviceId: "diesel-oil",
    startMin: 630,
    status: "scheduled",
    customerName: "Owen Gallagher",
    customerPhone: "(555) 622-8914",
    vehicleYear: 2020,
    vehicleMake: "GMC",
    vehicleModel: "Sierra 2500",
    licensePlate: "4GMC908",
    notes: "Duramax diesel oil service before highway haul.",
  },
]);

/**
 * Generates fresh mutable, conflict-free sample shop appointments anchored to todayDate (YYYY-MM-DD).
 */
export function createSampleAppointments(todayDate) {
  const anchorDate = todayDate === undefined ? getLocalIsoDate(new Date()) : todayDate;
  if (!parseIsoDate(anchorDate)) {
    throw new RangeError(`Invalid todayDate "${String(todayDate)}". Expected YYYY-MM-DD.`);
  }

  return SAMPLE_TEMPLATES.map((tpl) => {
    const pkg = SERVICE_BY_ID.get(tpl.serviceId);
    const date = shiftIsoDate(anchorDate, tpl.dayOffset);
    const stamp = `${date}T${formatTime24(tpl.startMin)}:00.000Z`;
    return {
      id: tpl.id,
      date,
      bayId: tpl.bayId,
      serviceId: tpl.serviceId,
      startMin: tpl.startMin,
      durationMin: pkg.durationMin,
      priceUsd: pkg.priceUsd,
      status: tpl.status,
      customerName: tpl.customerName,
      customerPhone: tpl.customerPhone,
      vehicleYear: tpl.vehicleYear,
      vehicleMake: tpl.vehicleMake,
      vehicleModel: tpl.vehicleModel,
      licensePlate: tpl.licensePlate,
      notes: tpl.notes,
      createdAt: stamp,
      updatedAt: stamp,
    };
  });
}
