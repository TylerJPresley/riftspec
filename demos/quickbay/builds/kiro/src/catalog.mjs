// Catalog: canonical QuickBay shop configuration and deterministic sample-day seed. Pure, DOM-free.

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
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
  { id: "bay-1", number: 1, name: "Bay 1", specialty: "Express Oil", technician: "Marcus Reid" },
  { id: "bay-2", number: 2, name: "Bay 2", specialty: "Full Synthetic & Filter", technician: "Elena Vance" },
  { id: "bay-3", number: 3, name: "Bay 3", specialty: "Multi-Point & Fluids", technician: "Devon Brooks" },
]);

export const SERVICES = deepFreeze([
  { id: "conventional-oil", name: "Conventional Oil Change", shortName: "Conventional", durationMin: 25, priceUsd: 49, description: "Conventional oil and new filter with fluid top-off." },
  { id: "full-synthetic", name: "Full Synthetic Oil Change", shortName: "Full Synthetic", durationMin: 30, priceUsd: 89, description: "Full synthetic oil and premium filter with fluid top-off." },
  { id: "high-mileage", name: "High-Mileage Oil Change", shortName: "High-Mileage", durationMin: 30, priceUsd: 74, description: "High-mileage blend with seal conditioner and new filter." },
  { id: "diesel-oil", name: "Diesel Oil & Filter", shortName: "Diesel Oil", durationMin: 45, priceUsd: 129, description: "Heavy-duty diesel oil and filter service." },
  { id: "oil-tire-bundle", name: "Oil + Tire Rotation Bundle", shortName: "Oil + Tire", durationMin: 45, priceUsd: 119, description: "Oil change plus four-wheel tire rotation." },
]);

export function getShopMeta() { return SHOP_META; }
export function getBays() { return BAYS; }
export function getBayById(id) { return BAYS.find((b) => b.id === id) || null; }
export function getValidBayIds() { return BAYS.map((b) => b.id); }
export function getServices() { return SERVICES; }
export function getServiceById(id) { return SERVICES.find((s) => s.id === id) || null; }
export function getValidServiceIds() { return SERVICES.map((s) => s.id); }
export function getShopHours() { return SHOP_HOURS; }

export function getValidStartTimes(durationMin) {
  if (typeof durationMin !== "number" || !Number.isFinite(durationMin) || durationMin <= 0) return [];
  const out = [];
  for (let m = SHOP_HOURS.openMin; m + durationMin <= SHOP_HOURS.closeMin; m += SHOP_HOURS.incrementMin) out.push(m);
  return out;
}

export function formatMinutes(min) {
  const h24 = Math.floor(min / 60);
  const m = min % 60;
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatTime24(min) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value) {
  if (typeof value !== "string") return false;
  const m = ISO_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function shiftIsoDate(isoDate, deltaDays) {
  if (!isValidIsoDate(isoDate)) throw new RangeError(`Expected YYYY-MM-DD date, received: ${String(isoDate)}`);
  const m = ISO_RE.exec(isoDate);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return `${String(dt.getUTCFullYear()).padStart(4, "0")}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

const CUSTOMERS = [
  ["Maya Lin", "555-0101", 2019, "Subaru", "Outback", "MLN-4821"],
  ["Jordan Ortiz", "555-0102", 2016, "Ford", "F-150", "JOR-7730"],
  ["Priya Natarajan", "555-0103", 2021, "Toyota", "RAV4", "PNR-2216"],
  ["Tom Becker", "555-0104", 2014, "Chevrolet", "Silverado 2500", "TBK-9051"],
  ["Alisha Grant", "555-0105", 2018, "Honda", "Civic", "ALG-1184"],
  ["Carlos Mendez", "555-0106", 2012, "Nissan", "Altima", "CMZ-6602"],
  ["Hannah Park", "555-0107", 2020, "Hyundai", "Tucson", "HPK-3375"],
  ["Reggie Sloan", "555-0108", 2015, "Ram", "2500 Diesel", "RGS-8814"],
  ["Dana Whitfield", "555-0109", 2017, "Mazda", "CX-5", "DWF-4090"],
  ["Luis Prado", "555-0110", 2010, "Toyota", "Camry", "LPR-2753"],
  ["Nina Kowalski", "555-0111", 2022, "Kia", "Sportage", "NKW-5961"],
  ["Owen Fitch", "555-0112", 2013, "Jeep", "Wrangler", "OFT-7128"],
  ["Sam Okafor", "555-0113", 2019, "Volkswagen", "Jetta", "SOK-3408"],
  ["Beth Alvarez", "555-0114", 2011, "Ford", "Escape", "BAL-9347"],
  ["Victor Chen", "555-0115", 2023, "Tesla", "Model Y", "VCH-1620"],
  ["Elise Moreau", "555-0116", 2016, "Audi", "A4", "EMO-8203"],
];

// [dayOffset, bayId, startMin, serviceId, status, customerIndex, notes]
const SEED_ROWS = [
  // Today, Bay 1
  [0, "bay-1", 480, "conventional-oil", "completed", 4, ""],
  [0, "bay-1", 540, "full-synthetic", "completed", 8, "Customer waiting in lounge."],
  [0, "bay-1", 600, "high-mileage", "in-bay", 0, "Check cabin air filter."],
  [0, "bay-1", 660, "diesel-oil", "scheduled", 7, ""],
  [0, "bay-1", 840, "conventional-oil", "scheduled", 9, "Drop-off, key in lockbox."],
  // Today, Bay 2
  [0, "bay-2", 495, "high-mileage", "completed", 5, ""],
  [0, "bay-2", 570, "full-synthetic", "ready", 6, "Pickup after 10:00 AM."],
  [0, "bay-2", 630, "diesel-oil", "in-bay", 3, "Oil pressure light reported."],
  [0, "bay-2", 780, "oil-tire-bundle", "scheduled", 2, "Winter tires in trunk."],
  // Today, Bay 3
  [0, "bay-3", 480, "conventional-oil", "no-show", 10, ""],
  [0, "bay-3", 510, "oil-tire-bundle", "completed", 11, ""],
  [0, "bay-3", 570, "high-mileage", "cancelled", 12, "Customer rescheduled by phone."],
  [0, "bay-3", 600, "full-synthetic", "checked-in", 1, "Early arrival."],
  [0, "bay-3", 690, "oil-tire-bundle", "scheduled", 13, ""],
  [0, "bay-3", 900, "diesel-oil", "scheduled", 14, ""],
  // Prior visits for returning customers
  [-42, "bay-2", 570, "full-synthetic", "completed", 0, "Synthetic upgrade."],
  [-85, "bay-1", 540, "conventional-oil", "completed", 1, ""],
  [-42, "bay-3", 600, "high-mileage", "completed", 2, "Recommended tire rotation next visit."],
  [-110, "bay-2", 615, "full-synthetic", "completed", 0, ""],
  // Tomorrow
  [1, "bay-1", 540, "conventional-oil", "scheduled", 15, ""],
  [1, "bay-2", 600, "oil-tire-bundle", "scheduled", 4, "Rotation requested."],
];

export function createSampleAppointments(todayDate) {
  if (!isValidIsoDate(todayDate)) throw new RangeError(`Expected YYYY-MM-DD date, received: ${String(todayDate)}`);
  return SEED_ROWS.map(([offset, bayId, startMin, serviceId, status, ci, notes], i) => {
    const service = SERVICES.find((s) => s.id === serviceId);
    const [customerName, customerPhone, vehicleYear, vehicleMake, vehicleModel, licensePlate] = CUSTOMERS[ci];
    const date = shiftIsoDate(todayDate, offset);
    return {
      id: `apt-seed-${String(i + 1).padStart(2, "0")}`,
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
      createdAt: `${shiftIsoDate(date, -2)}T09:00:00.000Z`,
      updatedAt: `${date}T07:00:00.000Z`,
    };
  });
}
