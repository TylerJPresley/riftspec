// SPDX-License-Identifier: MIT
/**
 * QuickBay Auto Service — Catalog (Layer 3: rsb-detail-catalog.md)
 *
 * Owns the canonical shop configuration (three service bays with assigned
 * technicians, five fixed-duration / fixed-price service packages, and the
 * 08:00-17:30 operating window on 15-minute start increments) plus the
 * deterministic sample-day seed generator anchored to a caller-supplied
 * local `YYYY-MM-DD` date.
 *
 * Zero dependencies, zero DOM references, zero clock reads: every function is
 * pure and synchronous so it runs identically in Node.js unit tests and in
 * browser ES modules.
 */

export const SHOP_META = Object.freeze({
  name: "QuickBay Auto Service",
  tagline: "3-Bay Oil Change & Express Maintenance Admin",
  license: "MIT",
  subpath: "/demos/quickbay/",
});

export const SHOP_HOURS = Object.freeze({
  openMin: 480,
  closeMin: 1050,
  openLabel: "08:00",
  closeLabel: "17:30",
  incrementMin: 15,
});

export const BAYS = Object.freeze(
  [
    { id: "bay-1", number: 1, name: "Bay 1", specialty: "Express Oil", technician: "Marcus Reid" },
    { id: "bay-2", number: 2, name: "Bay 2", specialty: "Full Synthetic & Filter", technician: "Elena Vance" },
    { id: "bay-3", number: 3, name: "Bay 3", specialty: "Multi-Point & Fluids", technician: "Devon Brooks" },
  ].map((bay) => Object.freeze(bay)),
);

export const SERVICES = Object.freeze(
  [
    {
      id: "conventional-oil",
      name: "Conventional Oil Change",
      shortName: "Conventional",
      durationMin: 25,
      priceUsd: 49,
      description: "Conventional motor oil, oil filter, and 30-point top-off.",
    },
    {
      id: "full-synthetic",
      name: "Full Synthetic Oil Change",
      shortName: "Full Synthetic",
      durationMin: 30,
      priceUsd: 89,
      description: "Full synthetic oil, premium filter, and tire pressure service.",
    },
    {
      id: "high-mileage",
      name: "High-Mileage Oil Change",
      shortName: "High-Mileage",
      durationMin: 30,
      priceUsd: 74,
      description: "High-mileage formula with seal conditioner and filter.",
    },
    {
      id: "diesel-oil",
      name: "Diesel Oil & Filter",
      shortName: "Diesel Oil",
      durationMin: 45,
      priceUsd: 129,
      description: "Heavy-duty diesel oil, filter, and undercarriage check.",
    },
    {
      id: "oil-tire-bundle",
      name: "Oil + Tire Rotation Bundle",
      shortName: "Oil + Tire",
      durationMin: 45,
      priceUsd: 119,
      description: "Oil and filter service bundled with a four-tire rotation.",
    },
  ].map((service) => Object.freeze(service)),
);

const BAY_IDS = Object.freeze(BAYS.map((bay) => bay.id));
const SERVICE_IDS = Object.freeze(SERVICES.map((service) => service.id));

export function getShopMeta() {
  return SHOP_META;
}

export function getBays() {
  return BAYS;
}

export function getBayById(id) {
  return BAYS.find((bay) => bay.id === id) || null;
}

export function getValidBayIds() {
  return BAY_IDS.slice();
}

export function getServices() {
  return SERVICES;
}

export function getServiceById(id) {
  return SERVICES.find((service) => service.id === id) || null;
}

export function getValidServiceIds() {
  return SERVICE_IDS.slice();
}

export function getShopHours() {
  return SHOP_HOURS;
}

/**
 * Every bookable 15-minute start time whose service fits at or before 17:30.
 * Rejects non-positive or non-finite durations with an empty array.
 */
export function getValidStartTimes(durationMin) {
  const { openMin, closeMin, incrementMin } = SHOP_HOURS;
  if (!Number.isFinite(durationMin) || durationMin <= 0) return [];
  const slots = [];
  for (let startMin = openMin; startMin + durationMin <= closeMin; startMin += incrementMin) {
    slots.push(startMin);
  }
  return slots;
}

const HOUR12 = ["12", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"];

function pad2(value) {
  return String(value).padStart(2, "0");
}

/** Integer minutes from midnight to a deterministic 12-hour label ("8:00 AM"). */
export function formatMinutes(min) {
  if (!Number.isFinite(min)) return "--:--";
  const total = Math.round(min);
  const hours24 = Math.floor(total / 60);
  const mins = total % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = HOUR12[hours24 % 12];
  return `${hours12}:${pad2(mins)} ${suffix}`;
}

/** Integer minutes from midnight to a zero-padded 24-hour string ("08:00"). */
export function formatTime24(min) {
  if (!Number.isFinite(min)) return "--:--";
  const total = Math.round(min);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function assertIsoDate(isoDate) {
  if (typeof isoDate !== "string") {
    throw new RangeError(`createSampleAppointments: expected a YYYY-MM-DD string, received ${typeof isoDate}`);
  }
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new RangeError(`createSampleAppointments: malformed date "${isoDate}" (expected YYYY-MM-DD)`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`createSampleAppointments: impossible calendar date "${isoDate}"`);
  }
  return { year, month, day };
}

/**
 * Shift an ISO calendar date by whole days using UTC arithmetic so daylight
 * saving transitions and host time zones cannot move the result by a day.
 */
export function shiftIsoDate(isoDate, deltaDays) {
  const { year, month, day } = assertIsoDate(isoDate);
  if (!Number.isFinite(deltaDays)) {
    throw new RangeError(`shiftIsoDate: deltaDays must be a finite number, received ${deltaDays}`);
  }
  const shifted = new Date(Date.UTC(year, month - 1, day + Math.trunc(deltaDays)));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/** Local `YYYY-MM-DD` for the operator's browser clock (caller-boundary only). */
export function localTodayDate(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * Deterministic, conflict-free sample shop day anchored to `todayDate`.
 *
 * Guarantees (detail.catalog-4.5):
 *   - at least 12 appointments on `todayDate` across all three bays, covering
 *     all five packages and all seven workflow statuses;
 *   - exactly one `in-bay` vehicle in `bay-1` and one in `bay-2`, with `bay-3`
 *     holding a `checked-in` vehicle ready for one-click progression;
 *   - zero overlapping `[startMin, startMin + durationMin)` intervals among
 *     active appointments on the same date and bay;
 *   - at least 4 completed prior-date visits for returning customers who also
 *     book on `todayDate`, plus 2 upcoming appointments on `todayDate + 1`.
 *
 * Returns fresh mutable objects with deterministic `apt-seed-NN` ids.
 */
export function createSampleAppointments(todayDate) {
  const { year, month, day } = assertIsoDate(todayDate);
  const todayIso = todayDate;
  const tomorrowIso = shiftIsoDate(todayDate, 1);
  const priorDates = [
    shiftIsoDate(todayDate, -42),
    shiftIsoDate(todayDate, -85),
    shiftIsoDate(todayDate, -110),
  ];

  const rows = [];
  const push = (row) => {
    rows.push(row);
  };

  // --- Bay 1: Express Oil (Marcus Reid) -------------------------------------
  push({ date: todayIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 480, status: "completed", customer: { name: "Dana Whitfield", phone: "(555) 214-8890", year: 2016, make: "Honda", model: "CR-V", plate: "7KRT412" }, notes: "Completed at open. Customer picked up before lunch." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 525, status: "completed", customer: { name: "Rafael Ortiz", phone: "(555) 668-3021", year: 2011, make: "Chevrolet", model: "Malibu", plate: "9FQX233" }, notes: "Filter replaced, tire pressures set." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "high-mileage", startMin: 570, status: "cancelled", customer: { name: "Priya Raman", phone: "(555) 902-4477", year: 2014, make: "Toyota", model: "Camry", plate: "4VBD880" }, notes: "Customer cancelled by phone; rescheduled for next week." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 600, status: "no-show", customer: { name: "Grant Ellery", phone: "(555) 331-7745", year: 2009, make: "Nissan", model: "Altima", plate: "2LMN657" }, notes: "No arrival, no call. Left after 30 minutes." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "full-synthetic", startMin: 630, status: "ready", customer: { name: "Alicia Brandt", phone: "(555) 447-9012", year: 2019, make: "Subaru", model: "Forester", plate: "8HCP104" }, notes: "Ready for pickup. Waiting on the customer to arrive." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 660, status: "in-bay", customer: { name: "Maya Lin", phone: "(555) 778-2264", year: 2018, make: "Honda", model: "Accord", plate: "5TRQ938" }, notes: "Vehicle on the lift now. Conventional oil and filter." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 705, status: "checked-in", customer: { name: "Owen Castellanos", phone: "(555) 129-6650", year: 2013, make: "Ford", model: "Escape", plate: "3WZE511" }, notes: "Arrived early, waiting for the lift to clear." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "high-mileage", startMin: 750, status: "scheduled", customer: { name: "Beth Nakamura", phone: "(555) 855-4193", year: 2008, make: "Toyota", model: "Avalon", plate: "6JKD270" }, notes: "Phone booking, high-mileage formula requested." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 795, status: "scheduled", customer: { name: "Ivan Petrov", phone: "(555) 240-8871", year: 2015, make: "Kia", model: "Sportage", plate: "1XSA449" }, notes: "Walk-in converted to a phone booking." });
  push({ date: todayIso, bayId: "bay-1", serviceId: "oil-tire-bundle", startMin: 840, status: "scheduled", customer: { name: "Chloe Barrett", phone: "(555) 690-3318", year: 2020, make: "Mazda", model: "CX-5", plate: "7BHT605" }, notes: "Bundle includes a four-tire rotation." });

  // --- Bay 2: Full Synthetic & Filter (Elena Vance) -------------------------
  push({ date: todayIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 495, status: "completed", customer: { name: "Marcus Adeyemi", phone: "(555) 512-7734", year: 2021, make: "Tesla", model: "Model 3", plate: "0ZEV318" }, notes: "Full synthetic service, no filter charge." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 540, status: "completed", customer: { name: "Lena Fischer", phone: "(555) 388-9260", year: 2017, make: "Volkswagen", model: "Jetta", plate: "4GHN772" }, notes: "Customer requested a multi-point inspection add-on." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "high-mileage", startMin: 585, status: "ready", customer: { name: "Tomas Berg", phone: "(555) 704-1189", year: 2010, make: "BMW", model: "328i", plate: "9PLC026" }, notes: "Ready for pickup. Invoice at the counter." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 615, status: "in-bay", customer: { name: "Sofia Marchetti", phone: "(555) 267-5540", year: 2022, make: "Hyundai", model: "Tucson", plate: "3YUF881" }, notes: "On the lift. Full synthetic and premium filter." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 660, status: "checked-in", customer: { name: "Derek Alvarado", phone: "(555) 921-3307", year: 2016, make: "Jeep", model: "Cherokee", plate: "5RDW147" }, notes: "Checked in at the counter, waiting for Bay 2." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 705, status: "scheduled", customer: { name: "Nina Kowalski", phone: "(555) 445-6628", year: 2018, make: "Audi", model: "Q5", plate: "8MNB590" }, notes: "Repeat customer, prefers Bay 2." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "oil-tire-bundle", startMin: 765, status: "scheduled", customer: { name: "Hugo Delgado", phone: "(555) 158-7794", year: 2019, make: "Ford", model: "F-150", plate: "2QWE336" }, notes: "Fleet vehicle, bundle with rotation." });
  push({ date: todayIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 825, status: "scheduled", customer: { name: "Amara Osei", phone: "(555) 803-2245", year: 2023, make: "Toyota", model: "RAV4", plate: "6TGH014" }, notes: "Booked online-style call-in." });

  // --- Bay 3: Multi-Point & Fluids (Devon Brooks) ---------------------------
  push({ date: todayIso, bayId: "bay-3", serviceId: "diesel-oil", startMin: 510, status: "completed", customer: { name: "Walter Nakashima", phone: "(555) 372-9918", year: 2015, make: "Ram", model: "ProMaster", plate: "1CVB703" }, notes: "Diesel service complete, undercarriage inspected." });
  push({ date: todayIso, bayId: "bay-3", serviceId: "oil-tire-bundle", startMin: 600, status: "ready", customer: { name: "Rosa Jimenez", phone: "(555) 619-4402", year: 2012, make: "GMC", model: "Sierra", plate: "7NMD258" }, notes: "Rotation done, vehicle staged by the door." });
  push({ date: todayIso, bayId: "bay-3", serviceId: "diesel-oil", startMin: 645, status: "checked-in", customer: { name: "Felix Adeyemi", phone: "(555) 285-7761", year: 2017, make: "Ford", model: "Transit", plate: "4BZX920" }, notes: "Checked in, waiting for an open lift in Bay 3." });
  push({ date: todayIso, bayId: "bay-3", serviceId: "high-mileage", startMin: 720, status: "scheduled", customer: { name: "Gwen Harrow", phone: "(555) 940-1136", year: 2011, make: "Chevrolet", model: "Equinox", plate: "9KLP482" }, notes: "High-mileage service with seal conditioner." });
  push({ date: todayIso, bayId: "bay-3", serviceId: "oil-tire-bundle", startMin: 780, status: "scheduled", customer: { name: "Samuel Okafor", phone: "(555) 573-8820", year: 2020, make: "Honda", model: "Pilot", plate: "3FVC617" }, notes: "Bundle booking, customer requested a 4:30 pickup." });
  push({ date: todayIso, bayId: "bay-3", serviceId: "diesel-oil", startMin: 855, status: "scheduled", customer: { name: "Ingrid Halvorsen", phone: "(555) 428-3395", year: 2014, make: "Mercedes-Benz", model: "Sprinter", plate: "0JWD549" }, notes: "Last diesel booking of the day." });

  // --- Upcoming bookings on tomorrow ----------------------------------------
  push({ date: tomorrowIso, bayId: "bay-2", serviceId: "full-synthetic", startMin: 540, status: "scheduled", customer: { name: "Maya Lin", phone: "(555) 778-2264", year: 2018, make: "Honda", model: "Accord", plate: "5TRQ938" }, notes: "Return visit booked at the counter today." });
  push({ date: tomorrowIso, bayId: "bay-1", serviceId: "conventional-oil", startMin: 600, status: "scheduled", customer: { name: "Owen Castellanos", phone: "(555) 129-6650", year: 2013, make: "Ford", model: "Escape", plate: "3WZE511" }, notes: "Follow-up oil service booked for tomorrow morning." });

  // --- Completed prior visits for returning customers -----------------------
  push({ date: priorDates[0], bayId: "bay-1", serviceId: "conventional-oil", startMin: 540, status: "completed", customer: { name: "Maya Lin", phone: "(555) 778-2264", year: 2018, make: "Honda", model: "Accord", plate: "5TRQ938" }, notes: "Prior oil change, 5,000-mile interval." });
  push({ date: priorDates[1], bayId: "bay-2", serviceId: "full-synthetic", startMin: 630, status: "completed", customer: { name: "Owen Castellanos", phone: "(555) 129-6650", year: 2013, make: "Ford", model: "Escape", plate: "3WZE511" }, notes: "Full synthetic service with cabin filter." });
  push({ date: priorDates[2], bayId: "bay-3", serviceId: "oil-tire-bundle", startMin: 705, status: "completed", customer: { name: "Rosa Jimenez", phone: "(555) 619-4402", year: 2012, make: "GMC", model: "Sierra", plate: "7NMD258" }, notes: "Rotation and oil service bundle." });
  push({ date: priorDates[0], bayId: "bay-2", serviceId: "high-mileage", startMin: 780, status: "completed", customer: { name: "Tomas Berg", phone: "(555) 704-1189", year: 2010, make: "BMW", model: "328i", plate: "9PLC026" }, notes: "High-mileage oil change, seal conditioner added." });
  push({ date: priorDates[1], bayId: "bay-1", serviceId: "conventional-oil", startMin: 495, status: "completed", customer: { name: "Dana Whitfield", phone: "(555) 214-8890", year: 2016, make: "Honda", model: "CR-V", plate: "7KRT412" }, notes: "Seasonal oil change before a road trip." });

  const appointments = rows.map((row, index) => {
    const service = getServiceById(row.serviceId);
    if (!service) {
      throw new RangeError(`createSampleAppointments: unknown service id "${row.serviceId}"`);
    }
    const bay = getBayById(row.bayId);
    if (!bay) {
      throw new RangeError(`createSampleAppointments: unknown bay id "${row.bayId}"`);
    }
    const createdAt = `${row.date}T${formatTime24(Math.max(SHOP_HOURS.openMin, row.startMin - 60))}:00.000Z`;
    return {
      id: `apt-seed-${pad2(index + 1)}`,
      date: row.date,
      bayId: row.bayId,
      serviceId: row.serviceId,
      startMin: row.startMin,
      durationMin: service.durationMin,
      priceUsd: service.priceUsd,
      status: row.status,
      customerName: row.customer.name,
      customerPhone: row.customer.phone,
      vehicleYear: row.customer.year,
      vehicleMake: row.customer.make,
      vehicleModel: row.customer.model,
      licensePlate: row.customer.plate,
      notes: row.notes,
      createdAt,
      updatedAt: createdAt,
    };
  });

  return appointments;
}