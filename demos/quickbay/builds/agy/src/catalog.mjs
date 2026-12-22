function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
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
    description: "Up to 5 qt conventional oil, new filter, and 10-point safety inspection.",
  },
  {
    id: "full-synthetic",
    name: "Full Synthetic Oil Change",
    shortName: "Full Synthetic",
    durationMin: 30,
    priceUsd: 89,
    description: "Full synthetic oil, OEM-grade filter, fluid top-off, and tire pressure check.",
  },
  {
    id: "high-mileage",
    name: "High-Mileage Oil Change",
    shortName: "High-Mileage",
    durationMin: 30,
    priceUsd: 74,
    description: "Seal-conditioning high-mileage oil, filter change, and under-hood check.",
  },
  {
    id: "diesel-oil",
    name: "Diesel Oil & Filter",
    shortName: "Diesel Oil",
    durationMin: 45,
    priceUsd: 129,
    description: "Heavy-duty diesel oil, filter service, and fuel-water separator inspection.",
  },
  {
    id: "oil-tire-bundle",
    name: "Oil + Tire Rotation Bundle",
    shortName: "Oil + Tire",
    durationMin: 45,
    priceUsd: 119,
    description: "Full synthetic oil change paired with four-wheel tire rotation and tread check.",
  },
]);

const BAY_MAP = new Map(BAYS.map((bay) => [bay.id, bay]));
const SERVICE_MAP = new Map(SERVICES.map((service) => [service.id, service]));
const VALID_BAY_IDS = Object.freeze(BAYS.map((bay) => bay.id));
const VALID_SERVICE_IDS = Object.freeze(SERVICES.map((service) => service.id));

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value) {
  if (typeof value !== "string") {
    return false;
  }
  const match = ISO_DATE_RE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function getShopMeta() {
  return SHOP_META;
}

export function getBays() {
  return BAYS;
}

export function getBayById(id) {
  if (typeof id !== "string") {
    return null;
  }
  return BAY_MAP.get(id) ?? null;
}

export function getValidBayIds() {
  return VALID_BAY_IDS;
}

export function getServices() {
  return SERVICES;
}

export function getServiceById(id) {
  if (typeof id !== "string") {
    return null;
  }
  return SERVICE_MAP.get(id) ?? null;
}

export function getValidServiceIds() {
  return VALID_SERVICE_IDS;
}

export function getShopHours() {
  return SHOP_HOURS;
}

export function getValidStartTimes(durationMin) {
  if (typeof durationMin !== "number" || !Number.isFinite(durationMin) || durationMin <= 0) {
    return [];
  }
  const slots = [];
  for (
    let min = SHOP_HOURS.openMin;
    min + durationMin <= SHOP_HOURS.closeMin;
    min += SHOP_HOURS.incrementMin
  ) {
    slots.push(min);
  }
  return slots;
}

function assertValidMinute(min) {
  if (!Number.isInteger(min) || min < 0 || min > 1439) {
    throw new RangeError(`Expected integer minutes in 0..1439, received: ${String(min)}`);
  }
}

export function formatMinutes(min) {
  assertValidMinute(min);
  const hours24 = Math.floor(min / 60);
  const mins = min % 60;
  const meridiem = hours24 < 12 ? "AM" : "PM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, "0")} ${meridiem}`;
}

export function formatTime24(min) {
  assertValidMinute(min);
  const hours24 = Math.floor(min / 60);
  const mins = min % 60;
  return `${String(hours24).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function shiftIsoDate(isoDate, deltaDays) {
  if (!isIsoDate(isoDate)) {
    throw new RangeError(`Invalid ISO date: ${String(isoDate)}`);
  }
  if (!Number.isInteger(deltaDays)) {
    throw new RangeError(`Expected integer deltaDays, received: ${String(deltaDays)}`);
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = String(shifted.getUTCFullYear()).padStart(4, "0");
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const SEED_TEMPLATES = deepFreeze([
  // 12 appointments on todayDate (deltaDays: 0)
  {
    id: "apt-seed-01",
    deltaDays: 0,
    bayId: "bay-1",
    startMin: 480,
    serviceId: "conventional-oil",
    status: "completed",
    customerName: "Maya Lin",
    customerPhone: "(555) 201-4418",
    vehicleYear: 2019,
    vehicleMake: "Honda",
    vehicleModel: "Civic",
    licensePlate: "KTR-4821",
    notes: "Customer requested windshield washer top-off.",
  },
  {
    id: "apt-seed-02",
    deltaDays: 0,
    bayId: "bay-1",
    startMin: 525,
    serviceId: "high-mileage",
    status: "ready",
    customerName: "Carlos Mendez",
    customerPhone: "(555) 318-7720",
    vehicleYear: 2016,
    vehicleMake: "Toyota",
    vehicleModel: "Camry",
    licensePlate: "BXM-9034",
    notes: "Keys at front desk; customer waiting in lounge.",
  },
  {
    id: "apt-seed-03",
    deltaDays: 0,
    bayId: "bay-1",
    startMin: 570,
    serviceId: "conventional-oil",
    status: "in-bay",
    customerName: "Priya Patel",
    customerPhone: "(555) 449-1823",
    vehicleYear: 2021,
    vehicleMake: "Mazda",
    vehicleModel: "CX-5",
    licensePlate: "VLP-6120",
    notes: "Check cabin air filter condition.",
  },
  {
    id: "apt-seed-04",
    deltaDays: 0,
    bayId: "bay-1",
    startMin: 630,
    serviceId: "full-synthetic",
    status: "scheduled",
    customerName: "Jordan Blake",
    customerPhone: "(555) 774-2901",
    vehicleYear: 2022,
    vehicleMake: "Subaru",
    vehicleModel: "Outback",
    licensePlate: "NWD-3345",
    notes: "0W-20 full synthetic requested.",
  },
  {
    id: "apt-seed-05",
    deltaDays: 0,
    bayId: "bay-2",
    startMin: 495,
    serviceId: "full-synthetic",
    status: "completed",
    customerName: "Hannah Brooks",
    customerPhone: "(555) 602-8814",
    vehicleYear: 2020,
    vehicleMake: "Ford",
    vehicleModel: "Escape",
    licensePlate: "RGF-2219",
    notes: "Reset oil life monitor after service.",
  },
  {
    id: "apt-seed-06",
    deltaDays: 0,
    bayId: "bay-2",
    startMin: 555,
    serviceId: "oil-tire-bundle",
    status: "in-bay",
    customerName: "Derek Cho",
    customerPhone: "(555) 815-3092",
    vehicleYear: 2023,
    vehicleMake: "Hyundai",
    vehicleModel: "Tucson",
    licensePlate: "SHT-7410",
    notes: "Front-to-back rotation and TPMS recheck.",
  },
  {
    id: "apt-seed-07",
    deltaDays: 0,
    bayId: "bay-2",
    startMin: 615,
    serviceId: "high-mileage",
    status: "checked-in",
    customerName: "Rosa Alvarez",
    customerPhone: "(555) 934-5106",
    vehicleYear: 2015,
    vehicleMake: "Nissan",
    vehicleModel: "Altima",
    licensePlate: "JMK-5582",
    notes: "Checked in early; waiting in lobby.",
  },
  {
    id: "apt-seed-08",
    deltaDays: 0,
    bayId: "bay-2",
    startMin: 675,
    serviceId: "full-synthetic",
    status: "no-show",
    customerName: "Gavin Pierce",
    customerPhone: "(555) 289-6431",
    vehicleYear: 2018,
    vehicleMake: "Chevrolet",
    vehicleModel: "Malibu",
    licensePlate: "PLD-1198",
    notes: "No answer on confirmation call.",
  },
  {
    id: "apt-seed-09",
    deltaDays: 0,
    bayId: "bay-3",
    startMin: 510,
    serviceId: "diesel-oil",
    status: "completed",
    customerName: "Trevor Walsh",
    customerPhone: "(555) 512-9047",
    vehicleYear: 2020,
    vehicleMake: "Ford",
    vehicleModel: "F-250",
    licensePlate: "TRK-8841",
    notes: "Drained fuel-water separator per checklist.",
  },
  {
    id: "apt-seed-10",
    deltaDays: 0,
    bayId: "bay-3",
    startMin: 585,
    serviceId: "oil-tire-bundle",
    status: "checked-in",
    customerName: "Naomi Grant",
    customerPhone: "(555) 640-7315",
    vehicleYear: 2021,
    vehicleMake: "Kia",
    vehicleModel: "Sorento",
    licensePlate: "CZN-4076",
    notes: "Ready for Bay 3 lift.",
  },
  {
    id: "apt-seed-11",
    deltaDays: 0,
    bayId: "bay-3",
    startMin: 660,
    serviceId: "diesel-oil",
    status: "scheduled",
    customerName: "Samira Haddad",
    customerPhone: "(555) 723-1954",
    vehicleYear: 2019,
    vehicleMake: "Ram",
    vehicleModel: "2500",
    licensePlate: "DSL-3090",
    notes: "Heavy-duty 15W-40 fleet service.",
  },
  {
    id: "apt-seed-12",
    deltaDays: 0,
    bayId: "bay-3",
    startMin: 780,
    serviceId: "conventional-oil",
    status: "cancelled",
    customerName: "Owen Foster",
    customerPhone: "(555) 891-4260",
    vehicleYear: 2017,
    vehicleMake: "Volkswagen",
    vehicleModel: "Jetta",
    licensePlate: "VWX-6624",
    notes: "Customer rescheduled for next week.",
  },
  // 4 completed prior-date historical visits for returning customers
  {
    id: "apt-seed-13",
    deltaDays: -42,
    bayId: "bay-1",
    startMin: 540,
    serviceId: "conventional-oil",
    status: "completed",
    customerName: "Maya Lin",
    customerPhone: "(555) 201-4418",
    vehicleYear: 2019,
    vehicleMake: "Honda",
    vehicleModel: "Civic",
    licensePlate: "KTR-4821",
    notes: "Prior express oil service; tires at 34 PSI.",
  },
  {
    id: "apt-seed-14",
    deltaDays: -85,
    bayId: "bay-2",
    startMin: 600,
    serviceId: "full-synthetic",
    status: "completed",
    customerName: "Hannah Brooks",
    customerPhone: "(555) 602-8814",
    vehicleYear: 2020,
    vehicleMake: "Ford",
    vehicleModel: "Escape",
    licensePlate: "RGF-2219",
    notes: "Prior synthetic oil and filter change.",
  },
  {
    id: "apt-seed-15",
    deltaDays: -110,
    bayId: "bay-3",
    startMin: 510,
    serviceId: "diesel-oil",
    status: "completed",
    customerName: "Trevor Walsh",
    customerPhone: "(555) 512-9047",
    vehicleYear: 2020,
    vehicleMake: "Ford",
    vehicleModel: "F-250",
    licensePlate: "TRK-8841",
    notes: "Prior diesel oil and fuel-water inspection.",
  },
  {
    id: "apt-seed-16",
    deltaDays: -85,
    bayId: "bay-1",
    startMin: 810,
    serviceId: "high-mileage",
    status: "completed",
    customerName: "Carlos Mendez",
    customerPhone: "(555) 318-7720",
    vehicleYear: 2016,
    vehicleMake: "Toyota",
    vehicleModel: "Camry",
    licensePlate: "BXM-9034",
    notes: "Prior high-mileage oil service.",
  },
  // 2 next-day upcoming visits (today + 1)
  {
    id: "apt-seed-17",
    deltaDays: 1,
    bayId: "bay-1",
    startMin: 510,
    serviceId: "full-synthetic",
    status: "scheduled",
    customerName: "Priya Patel",
    customerPhone: "(555) 449-1823",
    vehicleYear: 2021,
    vehicleMake: "Mazda",
    vehicleModel: "CX-5",
    licensePlate: "VLP-6120",
    notes: "Follow-up synthetic service for second vehicle check.",
  },
  {
    id: "apt-seed-18",
    deltaDays: 1,
    bayId: "bay-2",
    startMin: 570,
    serviceId: "oil-tire-bundle",
    status: "scheduled",
    customerName: "Derek Cho",
    customerPhone: "(555) 815-3092",
    vehicleYear: 2023,
    vehicleMake: "Hyundai",
    vehicleModel: "Tucson",
    licensePlate: "SHT-7410",
    notes: "Follow-up rotation torque check and fluid review.",
  },
]);

export function createSampleAppointments(todayDate) {
  if (!isIsoDate(todayDate)) {
    throw new RangeError(`Expected valid YYYY-MM-DD todayDate, received: ${String(todayDate)}`);
  }
  return SEED_TEMPLATES.map((tpl) => {
    const service = getServiceById(tpl.serviceId);
    const date = shiftIsoDate(todayDate, tpl.deltaDays);
    const timestamp = `${date}T${formatTime24(tpl.startMin)}:00Z`;
    return {
      id: tpl.id,
      date,
      bayId: tpl.bayId,
      serviceId: tpl.serviceId,
      startMin: tpl.startMin,
      durationMin: service.durationMin,
      priceUsd: service.priceUsd,
      status: tpl.status,
      customerName: tpl.customerName,
      customerPhone: tpl.customerPhone,
      vehicleYear: tpl.vehicleYear,
      vehicleMake: tpl.vehicleMake,
      vehicleModel: tpl.vehicleModel,
      licensePlate: tpl.licensePlate,
      notes: tpl.notes,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  });
}
