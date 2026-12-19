import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_META,
  SHOP_HOURS,
  BAYS,
  SERVICES,
  SERVICE_PACKAGES,
  ACTIVE_STATUSES,
  TERMINAL_STATUSES,
  ALL_STATUSES,
  APPOINTMENT_STATUSES,
  getShopMeta,
  getBays,
  getBayById,
  getValidBayIds,
  getServices,
  getServiceById,
  getPackageById,
  getValidServiceIds,
  getShopHours,
  getValidStartTimes,
  getStartTimeSlots,
  getLocalIsoDate,
  parseIsoDate,
  shiftIsoDate,
  formatMinutes,
  formatTimeMin,
  formatTime24,
  createSampleAppointments,
} from "../src/catalog.mjs";

test("Catalog exposes canonical 3 bays, 5 service packages, shop hours, and status lists deeply frozen", () => {
  assert.equal(SHOP_META.name, "QuickBay Auto Service");
  assert.equal(SHOP_META.license, "MIT");
  assert.equal(SHOP_META.subpath, "/demos/quickbay/");
  assert.deepEqual(getShopMeta(), SHOP_META);

  assert.equal(BAYS.length, 3);
  assert.deepEqual(getValidBayIds(), ["bay-1", "bay-2", "bay-3"]);
  assert.equal(getBayById("bay-1").technician, "Marcus Reid");
  assert.equal(getBayById("bay-1").specialty, "Express Oil");
  assert.equal(getBayById("bay-2").technician, "Elena Vance");
  assert.equal(getBayById("bay-2").specialty, "Full Synthetic & Filter");
  assert.equal(getBayById("bay-3").technician, "Devon Brooks");
  assert.equal(getBayById("bay-3").specialty, "Multi-Point & Fluids");
  assert.equal(getBayById("bay-99"), null);
  assert.deepEqual(getBays(), BAYS);

  assert.equal(SERVICES.length, 5);
  assert.strictEqual(SERVICE_PACKAGES, SERVICES);
  assert.deepEqual(getValidServiceIds(), [
    "conventional-oil",
    "full-synthetic",
    "high-mileage",
    "diesel-oil",
    "oil-tire-bundle",
  ]);
  assert.equal(getServiceById("conventional-oil").durationMin, 25);
  assert.equal(getServiceById("conventional-oil").priceUsd, 49);
  assert.equal(getPackageById("full-synthetic").durationMin, 30);
  assert.equal(getPackageById("full-synthetic").priceUsd, 89);
  assert.equal(getPackageById("high-mileage").durationMin, 30);
  assert.equal(getPackageById("high-mileage").priceUsd, 74);
  assert.equal(getPackageById("diesel-oil").durationMin, 45);
  assert.equal(getPackageById("diesel-oil").priceUsd, 129);
  assert.equal(getPackageById("oil-tire-bundle").durationMin, 45);
  assert.equal(getPackageById("oil-tire-bundle").priceUsd, 119);
  assert.equal(getPackageById("unknown-pkg"), null);
  assert.deepEqual(getServices(), SERVICES);

  assert.deepEqual(SHOP_HOURS, {
    openMin: 480,
    closeMin: 1050,
    openLabel: "08:00",
    closeLabel: "17:30",
    incrementMin: 15,
  });
  assert.deepEqual(getShopHours(), SHOP_HOURS);

  assert.deepEqual(ACTIVE_STATUSES, ["scheduled", "checked-in", "in-bay", "ready"]);
  assert.deepEqual(TERMINAL_STATUSES, ["completed", "no-show", "cancelled"]);
  assert.deepEqual(ALL_STATUSES, [
    "scheduled",
    "checked-in",
    "in-bay",
    "ready",
    "completed",
    "no-show",
    "cancelled",
  ]);
  assert.strictEqual(APPOINTMENT_STATUSES, ALL_STATUSES);

  // Deep freeze assertions
  assert.ok(Object.isFrozen(SHOP_META));
  assert.ok(Object.isFrozen(SHOP_HOURS));
  assert.ok(Object.isFrozen(BAYS));
  for (const bay of BAYS) assert.ok(Object.isFrozen(bay));
  assert.ok(Object.isFrozen(SERVICES));
  for (const svc of SERVICES) assert.ok(Object.isFrozen(svc));
  assert.ok(Object.isFrozen(ACTIVE_STATUSES));
  assert.ok(Object.isFrozen(TERMINAL_STATUSES));
  assert.ok(Object.isFrozen(ALL_STATUSES));

  assert.throws(() => {
    BAYS[0].technician = "Someone Else";
  }, TypeError);
  assert.throws(() => {
    SERVICES[0].priceUsd = 1;
  }, TypeError);
});

test("getValidStartTimes / getStartTimeSlots enforce 08:00-17:30 window and 15-min increments", () => {
  const slots25 = getValidStartTimes(25);
  const slots30 = getValidStartTimes(30);
  const slots45 = getValidStartTimes(45);

  assert.equal(slots25.length, 37);
  assert.equal(slots25[0], 480);
  assert.equal(slots25[slots25.length - 1], 1020); // 17:00 + 25 = 17:25 <= 17:30

  assert.equal(slots30.length, 37);
  assert.equal(slots30[0], 480);
  assert.equal(slots30[slots30.length - 1], 1020); // 17:00 + 30 = 17:30

  assert.equal(slots45.length, 36);
  assert.equal(slots45[0], 480);
  assert.equal(slots45[slots45.length - 1], 1005); // 16:45 + 45 = 17:30

  assert.deepEqual(getStartTimeSlots(30), slots30);

  // Non-positive or non-finite durations return empty array
  assert.deepEqual(getValidStartTimes(0), []);
  assert.deepEqual(getValidStartTimes(-15), []);
  assert.deepEqual(getValidStartTimes(Number.NaN), []);
  assert.deepEqual(getValidStartTimes(Number.POSITIVE_INFINITY), []);
  assert.deepEqual(getValidStartTimes("30"), []);
  assert.deepEqual(getValidStartTimes(600), []); // exceeds 9.5h operating window
});

test("Date and time formatting/arithmetic helpers are deterministic across DST and leap years", () => {
  assert.deepEqual(parseIsoDate("2026-05-14"), { year: 2026, month: 5, day: 14 });
  assert.equal(parseIsoDate("2026-02-29"), null); // 2026 is not a leap year
  assert.deepEqual(parseIsoDate("2024-02-29"), { year: 2024, month: 2, day: 29 });
  assert.equal(parseIsoDate("2026-5-14"), null);
  assert.equal(parseIsoDate("not-a-date"), null);
  assert.equal(parseIsoDate(""), null);

  // DST spring-forward and fall-back calendar shifts stay exact
  assert.equal(shiftIsoDate("2026-03-08", 1), "2026-03-09");
  assert.equal(shiftIsoDate("2026-03-09", -1), "2026-03-08");
  assert.equal(shiftIsoDate("2026-11-01", 1), "2026-11-02");
  assert.equal(shiftIsoDate("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftIsoDate("2024-02-28", 1), "2024-02-29");
  assert.equal(shiftIsoDate("2024-02-28", 2), "2024-03-01");
  assert.throws(() => shiftIsoDate("2026-02-30", 1), RangeError);
  assert.throws(() => shiftIsoDate("2026-05-01", 1.5), RangeError);

  assert.equal(formatMinutes(480), "8:00 AM");
  assert.equal(formatMinutes(735), "12:15 PM");
  assert.equal(formatMinutes(1050), "5:30 PM");
  assert.equal(formatMinutes(0), "12:00 AM");
  assert.equal(formatTimeMin(585), "9:45 AM");
  assert.equal(formatTime24(480), "08:00");
  assert.equal(formatTime24(1050), "17:30");
  assert.throws(() => formatMinutes(-1), RangeError);
  assert.throws(() => formatMinutes(1440), RangeError);

  const localIso = getLocalIsoDate(new Date(2026, 4, 9)); // May 9, 2026 local
  assert.equal(localIso, "2026-05-09");
  assert.throws(() => getLocalIsoDate(new Date("invalid")), RangeError);
});

test("createSampleAppointments generates deterministic, conflict-free, realistic shop schedule anchored to todayDate", () => {
  const today = "2026-06-15";
  const tomorrow = shiftIsoDate(today, 1);

  const sampleA = createSampleAppointments(today);
  const sampleB = createSampleAppointments(today);

  // Deterministic across calls and returns fresh mutable clones
  assert.deepEqual(sampleA, sampleB);
  sampleA[0].customerName = "Mutated";
  assert.notEqual(sampleB[0].customerName, "Mutated");

  // Throws RangeError on malformed date strings
  assert.throws(() => createSampleAppointments("2026-6-15"), RangeError);
  assert.throws(() => createSampleAppointments("2026-02-30"), RangeError);
  assert.throws(() => createSampleAppointments(""), RangeError);
  assert.throws(() => createSampleAppointments(null), RangeError);

  const todayApts = sampleB.filter((a) => a.date === today);
  const pastApts = sampleB.filter((a) => a.date < today);
  const tomorrowApts = sampleB.filter((a) => a.date === tomorrow);

  // Volume requirements
  assert.ok(todayApts.length >= 12, `Expected >=12 today appointments, got ${todayApts.length}`);
  assert.ok(pastApts.length >= 4, `Expected >=4 historical appointments, got ${pastApts.length}`);
  assert.ok(tomorrowApts.length >= 2, `Expected >=2 tomorrow appointments, got ${tomorrowApts.length}`);

  // All 3 bays, all 5 packages, all 7 statuses represented on todayDate
  assert.deepEqual(
    [...new Set(todayApts.map((a) => a.bayId))].sort(),
    ["bay-1", "bay-2", "bay-3"],
  );
  assert.deepEqual(
    [...new Set(todayApts.map((a) => a.serviceId))].sort(),
    ["conventional-oil", "diesel-oil", "full-synthetic", "high-mileage", "oil-tire-bundle"],
  );
  assert.deepEqual(
    [...new Set(todayApts.map((a) => a.status))].sort(),
    [...ALL_STATUSES].sort(),
  );

  // In-bay occupancy: 1 in bay-1, 1 in bay-2, 0 in bay-3 (with checked-in ready to advance on bay-3)
  assert.equal(todayApts.filter((a) => a.bayId === "bay-1" && a.status === "in-bay").length, 1);
  assert.equal(todayApts.filter((a) => a.bayId === "bay-2" && a.status === "in-bay").length, 1);
  assert.equal(todayApts.filter((a) => a.bayId === "bay-3" && a.status === "in-bay").length, 0);
  assert.ok(todayApts.filter((a) => a.bayId === "bay-3" && a.status === "checked-in").length >= 1);

  // Historical visits are completed and linked to returning customers who have bookings on todayDate
  const todayPhones = new Set(todayApts.map((a) => a.customerPhone));
  const todayPlates = new Set(todayApts.map((a) => a.licensePlate));
  for (const apt of pastApts) {
    assert.equal(apt.status, "completed");
    assert.ok(todayPhones.has(apt.customerPhone), `Past visit ${apt.id} phone should match a today customer`);
    assert.ok(todayPlates.has(apt.licensePlate), `Past visit ${apt.id} plate should match a today vehicle`);
  }

  // Unique IDs, valid operating windows, exact package duration/price, and zero active overlaps
  const seenIds = new Set();
  const activeByDateBay = new Map();
  for (const apt of sampleB) {
    assert.ok(!seenIds.has(apt.id), `Duplicate seed id ${apt.id}`);
    seenIds.add(apt.id);
    const pkg = getServiceById(apt.serviceId);
    assert.ok(pkg, `Invalid serviceId ${apt.serviceId}`);
    assert.ok(getBayById(apt.bayId), `Invalid bayId ${apt.bayId}`);
    assert.equal(apt.durationMin, pkg.durationMin);
    assert.equal(apt.priceUsd, pkg.priceUsd);
    assert.equal(apt.startMin % 15, 0);
    assert.ok(apt.startMin >= 480);
    assert.ok(apt.startMin + apt.durationMin <= 1050);

    if (ACTIVE_STATUSES.includes(apt.status)) {
      const key = `${apt.date}|${apt.bayId}`;
      const list = activeByDateBay.get(key) ?? [];
      for (const existing of list) {
        const overlaps =
          existing.startMin < apt.startMin + apt.durationMin &&
          apt.startMin < existing.startMin + existing.durationMin;
        assert.equal(overlaps, false, `Active seed overlap between ${existing.id} and ${apt.id}`);
      }
      list.push(apt);
      activeByDateBay.set(key, list);
    }
  }
});
