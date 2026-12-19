import test from "node:test";
import assert from "node:assert/strict";
import { createSampleAppointments, shiftIsoDate } from "../src/catalog.mjs";
import {
  ACTIVE_STATUSES,
  TERMINAL_STATUSES,
  ALL_STATUSES,
  ALLOWED_TRANSITIONS,
  getAllowedTransitions,
  canTransitionStatus,
  getNextPrimaryStatus,
  validateAppointmentInput,
  detectBayConflict,
  checkBookingConflict,
  findNextOpenSlot,
  findNextOpenSlots,
  validateScheduleInvariants,
  upsertAppointment,
  createAppointment,
  updateAppointment,
  transitionAppointmentStatus,
  transitionAppointment,
  getBayBoardSnapshot,
  computeDailyKpis,
  filterQueue,
  getCustomerVehicleHistory,
  buildReturnVisitDraft,
} from "../src/scheduler.mjs";

const TODAY = "2026-06-15";

function makeApt(overrides = {}) {
  return {
    id: "apt-1",
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 540,
    durationMin: 30,
    priceUsd: 89,
    status: "scheduled",
    customerName: "Alex Rivera",
    customerPhone: "(555) 123-4567",
    vehicleYear: 2022,
    vehicleMake: "Honda",
    vehicleModel: "Accord",
    licensePlate: "8ABC123",
    notes: "",
    createdAt: "2026-06-15T08:00:00.000Z",
    updatedAt: "2026-06-15T08:00:00.000Z",
    ...overrides,
  };
}

test("Status constants, allowed transitions, and primary progression match blueprint", () => {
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
  assert.ok(Object.isFrozen(ALLOWED_TRANSITIONS));

  assert.deepEqual(getAllowedTransitions("scheduled"), ["checked-in", "no-show", "cancelled"]);
  assert.deepEqual(getAllowedTransitions("checked-in"), ["in-bay", "scheduled", "no-show", "cancelled"]);
  assert.deepEqual(getAllowedTransitions("in-bay"), ["ready", "checked-in", "cancelled"]);
  assert.deepEqual(getAllowedTransitions("ready"), ["completed", "in-bay"]);
  assert.deepEqual(getAllowedTransitions("completed"), []);
  assert.deepEqual(getAllowedTransitions("no-show"), []);
  assert.deepEqual(getAllowedTransitions("cancelled"), []);
  assert.deepEqual(getAllowedTransitions("bogus"), []);

  assert.equal(getNextPrimaryStatus("scheduled"), "checked-in");
  assert.equal(getNextPrimaryStatus("checked-in"), "in-bay");
  assert.equal(getNextPrimaryStatus("in-bay"), "ready");
  assert.equal(getNextPrimaryStatus("ready"), "completed");
  assert.equal(getNextPrimaryStatus("completed"), null);
  assert.equal(getNextPrimaryStatus("no-show"), null);
  assert.equal(getNextPrimaryStatus("cancelled"), null);

  assert.equal(canTransitionStatus("scheduled", "checked-in"), true);
  assert.equal(canTransitionStatus("scheduled", "in-bay"), false);
  assert.equal(canTransitionStatus("completed", "scheduled"), false);
  assert.equal(canTransitionStatus("cancelled", "checked-in"), false);
});

test("validateAppointmentInput enforces all field bounds and Catalog references", () => {
  const ok = validateAppointmentInput({
    date: TODAY,
    bayId: "bay-2",
    serviceId: "diesel-oil",
    startMin: 600,
    customerName: "  Samira Patel  ",
    customerPhone: "+1 (555) 890-1234",
    vehicleYear: 2023,
    vehicleMake: "Ford",
    vehicleModel: "F-250",
    licensePlate: "9TRK222",
    notes: "Check DEF level",
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized.customerName, "Samira Patel");
  assert.equal(ok.normalized.durationMin, 45);
  assert.equal(ok.normalized.priceUsd, 129);
  assert.equal(ok.normalized.status, "scheduled");

  // Bad date
  assert.equal(validateAppointmentInput({ ...ok.normalized, date: "2026-02-30" }).valid, false);
  // Bad bay
  assert.equal(validateAppointmentInput({ ...ok.normalized, bayId: "bay-9" }).valid, false);
  // Bad service
  assert.equal(validateAppointmentInput({ ...ok.normalized, serviceId: "wash" }).valid, false);
  // Out of operating window (17:00 + 45min = 17:45 > 17:30)
  assert.equal(validateAppointmentInput({ ...ok.normalized, startMin: 1020 }).valid, false);
  // Non-15-min increment
  assert.equal(validateAppointmentInput({ ...ok.normalized, startMin: 545 }).valid, false);
  // Bad phone (too few digits / illegal letters)
  assert.equal(validateAppointmentInput({ ...ok.normalized, customerPhone: "555-12" }).valid, false);
  assert.equal(validateAppointmentInput({ ...ok.normalized, customerPhone: "555-CALL-NOW" }).valid, false);
  // Bad year bounds
  assert.equal(validateAppointmentInput({ ...ok.normalized, vehicleYear: 1949 }).valid, false);
  assert.equal(validateAppointmentInput({ ...ok.normalized, vehicleYear: 2036 }).valid, false);
  // Too long fields
  assert.equal(validateAppointmentInput({ ...ok.normalized, customerName: "A".repeat(81) }).valid, false);
  assert.equal(validateAppointmentInput({ ...ok.normalized, licensePlate: "P".repeat(17) }).valid, false);
  assert.equal(validateAppointmentInput({ ...ok.normalized, notes: "N".repeat(281) }).valid, false);
});

test("detectBayConflict / checkBookingConflict enforces half-open [startMin, endMin), back-to-back, window bounds, and terminal release", () => {
  const existing = [
    makeApt({ id: "a1", bayId: "bay-1", serviceId: "conventional-oil", startMin: 540, durationMin: 25, status: "scheduled" }), // 09:00–09:25
    makeApt({ id: "a2", bayId: "bay-1", serviceId: "full-synthetic", startMin: 600, durationMin: 30, status: "checked-in" }), // 10:00–10:30
    makeApt({ id: "a3", bayId: "bay-1", serviceId: "full-synthetic", startMin: 660, durationMin: 30, status: "cancelled" }), // 11:00–11:30 terminal
    makeApt({ id: "a4", bayId: "bay-1", serviceId: "full-synthetic", startMin: 720, durationMin: 30, status: "completed" }), // 12:00–12:30 terminal
    makeApt({ id: "a5", bayId: "bay-1", serviceId: "full-synthetic", startMin: 780, durationMin: 30, status: "no-show" }), // 13:00–13:30 terminal
  ];

  // 25-min package at 09:00–09:25 MUST collide with 09:15 booking
  const overlap25 = checkBookingConflict(existing, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 555, // 09:15
  });
  assert.equal(overlap25.hasConflict, true);
  assert.equal(overlap25.reason, "overlap");
  assert.equal(overlap25.conflict.id, "a1");
  assert.equal(overlap25.conflicts.length, 1);

  // Back-to-back exact boundary 10:30 after 10:00–10:30 MUST be allowed
  const backToBack = detectBayConflict(existing, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 630, // 10:30
  });
  assert.equal(backToBack.hasConflict, false);
  assert.equal(backToBack.reason, null);
  assert.equal(backToBack.conflict, null);

  // Back-to-back preceding 09:30–10:00 right before 10:00–10:30 MUST be allowed
  const preceding = detectBayConflict(existing, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 570, // 09:30–10:00
  });
  assert.equal(preceding.hasConflict, false);

  // Exclude self when editing
  const selfEdit = checkBookingConflict(
    existing,
    { date: TODAY, bayId: "bay-1", serviceId: "full-synthetic", startMin: 600 },
    { excludeId: "a2" },
  );
  assert.equal(selfEdit.hasConflict, false);

  // Terminal appointments (cancelled, completed, no-show) free the slot
  for (const startMin of [660, 720, 780]) {
    const res = detectBayConflict(existing, {
      date: TODAY,
      bayId: "bay-1",
      serviceId: "full-synthetic",
      startMin,
    });
    assert.equal(res.hasConflict, false, `Terminal slot at ${startMin} should be open`);
  }

  // Different bay does not collide
  const otherBay = detectBayConflict(existing, {
    date: TODAY,
    bayId: "bay-2",
    serviceId: "full-synthetic",
    startMin: 540,
  });
  assert.equal(otherBay.hasConflict, false);

  // Out of operating window (< 480 or end > 1050)
  const beforeOpen = checkBookingConflict(existing, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 465,
  });
  assert.equal(beforeOpen.hasConflict, true);
  assert.equal(beforeOpen.reason, "out-of-hours");

  const pastClose = checkBookingConflict(existing, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "diesel-oil", // 45 min
    startMin: 1020, // 17:00 + 45 = 17:45 > 17:30
  });
  assert.equal(pastClose.hasConflict, true);
  assert.equal(pastClose.reason, "out-of-hours");

  // Non-15-min increment
  const badIncrement = checkBookingConflict(existing, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 545,
  });
  assert.equal(badIncrement.hasConflict, true);
  assert.equal(badIncrement.reason, "invalid-increment");
});

test("findNextOpenSlot prioritizes same bay >= preferred, then other bays >= preferred, then earlier slots, or null if full", () => {
  // 1) Same bay >= preferredStartMin
  const list1 = [
    makeApt({ id: "a1", bayId: "bay-1", startMin: 540, durationMin: 30, status: "scheduled" }),
  ];
  const slot1 = findNextOpenSlot(list1, {
    date: TODAY,
    preferredBayId: "bay-1",
    preferredStartMin: 540,
    durationMin: 30,
  });
  assert.deepEqual(slot1, {
    date: TODAY,
    bayId: "bay-1",
    startMin: 570,
    endMin: 600,
    sameBay: true,
  });

  // 2) Fill bay-1 from 16:00..17:30; ask for bay-1 at 16:00 -> should jump to bay-2 at 16:00
  const list2 = [
    makeApt({ id: "b1-1", bayId: "bay-1", startMin: 960, durationMin: 45, status: "scheduled" }),
    makeApt({ id: "b1-2", bayId: "bay-1", startMin: 1005, durationMin: 45, status: "scheduled" }),
  ];
  const slot2 = findNextOpenSlot(list2, {
    date: TODAY,
    preferredBayId: "bay-1",
    preferredStartMin: 960,
    durationMin: 45,
  });
  assert.deepEqual(slot2, {
    date: TODAY,
    bayId: "bay-2",
    startMin: 960,
    endMin: 1005,
    sameBay: false,
  });

  // 3) Fill ALL 3 bays from 16:00..17:30; ask for 16:00 -> falls back to earlier same-day slot (08:00 on bay-1)
  const list3 = [
    ...list2,
    makeApt({ id: "b2-1", bayId: "bay-2", startMin: 960, durationMin: 45, status: "scheduled" }),
    makeApt({ id: "b2-2", bayId: "bay-2", startMin: 1005, durationMin: 45, status: "scheduled" }),
    makeApt({ id: "b3-1", bayId: "bay-3", startMin: 960, durationMin: 45, status: "scheduled" }),
    makeApt({ id: "b3-2", bayId: "bay-3", startMin: 1005, durationMin: 45, status: "scheduled" }),
  ];
  const slot3 = findNextOpenSlot(list3, {
    date: TODAY,
    preferredBayId: "bay-1",
    preferredStartMin: 960,
    durationMin: 45,
  });
  assert.deepEqual(slot3, {
    date: TODAY,
    bayId: "bay-1",
    startMin: 480,
    endMin: 525,
    sameBay: true,
  });

  // 4) Completely full day across all 3 bays -> returns null
  const fullDay = [];
  let seq = 0;
  for (const bayId of ["bay-1", "bay-2", "bay-3"]) {
    for (let startMin = 480; startMin < 1050; startMin += 30) {
      fullDay.push(
        makeApt({
          id: `full-${++seq}`,
          bayId,
          serviceId: "full-synthetic",
          startMin,
          durationMin: 30,
          status: "scheduled",
        }),
      );
    }
  }
  const slotFull = findNextOpenSlot(fullDay, {
    date: TODAY,
    preferredBayId: "bay-1",
    preferredStartMin: 480,
    durationMin: 30,
  });
  assert.equal(slotFull, null);
  assert.deepEqual(
    findNextOpenSlots(fullDay, { date: TODAY, preferredBayId: "bay-1", preferredStartMin: 480, durationMin: 30 }),
    [],
  );
});

test("transitionAppointment / transitionAppointmentStatus enforces state machine and single-vehicle-in-bay guard", () => {
  const sample = createSampleAppointments(TODAY);
  const originalSnapshot = JSON.stringify(sample);

  // Bay 1 already has apt-seed-03 (Priya Patel, 2020 Subaru Impreza) in-bay;
  // trying to move apt-seed-04 (checked-in on bay-1 at a non-overlapping time!) to in-bay MUST fail
  const blocked = transitionAppointment(sample, "apt-seed-04", "in-bay");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "bay-occupied");
  assert.equal(blocked.conflict.id, "apt-seed-03");
  assert.match(blocked.error, /2020 Subaru Impreza/);
  assert.equal(JSON.stringify(sample), originalSnapshot); // immutable

  // Bay 3 has NO in-bay vehicle; moving apt-seed-12 (checked-in) -> in-bay -> ready -> completed succeeds
  const step1 = transitionAppointmentStatus(sample, "apt-seed-12", "in-bay", "2026-06-15T10:00:00.000Z");
  assert.equal(step1.ok, true);
  assert.equal(step1.appointment.status, "in-bay");
  assert.equal(step1.appointment.updatedAt, "2026-06-15T10:00:00.000Z");

  // Backward correction: in-bay -> checked-in allowed
  const back = transitionAppointmentStatus(step1.appointments, "apt-seed-12", "checked-in");
  assert.equal(back.ok, true);
  assert.equal(back.appointment.status, "checked-in");

  // Forward to ready -> completed
  const step2 = transitionAppointmentStatus(step1.appointments, "apt-seed-12", "ready");
  assert.equal(step2.ok, true);
  const step3 = transitionAppointmentStatus(step2.appointments, "apt-seed-12", "completed");
  assert.equal(step3.ok, true);

  // Terminal status immutable
  const reopen = transitionAppointmentStatus(step3.appointments, "apt-seed-12", "ready");
  assert.equal(reopen.ok, false);
  assert.equal(reopen.reason, "invalid-transition");

  // Skipping stages rejected (scheduled -> in-bay)
  const skip = transitionAppointmentStatus(sample, "apt-seed-05", "in-bay");
  assert.equal(skip.ok, false);
  assert.equal(skip.reason, "invalid-transition");
});

test("createAppointment, updateAppointment, and upsertAppointment enforce invariants atomically with suggestedSlot on conflict", () => {
  const sample = createSampleAppointments(TODAY);

  // Conflict create returns exact conflict + suggestedSlot and does not mutate
  const conflicted = createAppointment(sample, {
    date: TODAY,
    bayId: "bay-1",
    serviceId: "full-synthetic",
    startMin: 570, // collides with apt-seed-03 (09:30–09:55)
    customerName: "Nina Brooks",
    customerPhone: "(555) 211-9001",
    vehicleYear: 2021,
    vehicleMake: "Nissan",
    vehicleModel: "Rogue",
    licensePlate: "7NSN101",
  });
  assert.equal(conflicted.ok, false);
  assert.equal(conflicted.conflict.id, "apt-seed-03");
  assert.ok(conflicted.suggestedSlot);
  assert.equal(conflicted.suggestedSlot.date, TODAY);

  // Valid create using suggestedSlot
  const created = createAppointment(
    sample,
    {
      date: conflicted.suggestedSlot.date,
      bayId: conflicted.suggestedSlot.bayId,
      serviceId: "full-synthetic",
      startMin: conflicted.suggestedSlot.startMin,
      customerName: "Nina Brooks",
      customerPhone: "(555) 211-9001",
      vehicleYear: 2021,
      vehicleMake: "Nissan",
      vehicleModel: "Rogue",
      licensePlate: "7NSN101",
    },
    { idGenerator: () => "apt-test-100", nowIso: "2026-06-15T10:05:00.000Z" },
  );
  assert.equal(created.ok, true);
  assert.equal(created.appointment.id, "apt-test-100");
  assert.equal(created.appointment.durationMin, 30);
  assert.equal(created.appointment.priceUsd, 89);
  assert.equal(created.appointments.length, sample.length + 1);

  // Update existing appointment cleanly (editing notes without self-conflict)
  const updated = updateAppointment(created.appointments, "apt-test-100", {
    notes: "Prefers synthetic 5W-30",
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.appointment.notes, "Prefers synthetic 5W-30");

  // Updating a terminal appointment's status to active is blocked
  const illegalReopen = updateAppointment(sample, "apt-seed-01", { status: "scheduled" });
  assert.equal(illegalReopen.ok, false);

  // Upsert creates or updates seamlessly
  const upserted = upsertAppointment(
    sample,
    { ...sample.find((a) => a.id === "apt-seed-05"), notes: "Updated via upsert" },
    "2026-06-15T10:10:00.000Z",
  );
  assert.equal(upserted.ok, true);
  assert.equal(upserted.appointment.notes, "Updated via upsert");
});

test("validateScheduleInvariants passes on sample schedule and catches overlaps and duplicate in-bay vehicles", () => {
  const sample = createSampleAppointments(TODAY);
  assert.deepEqual(validateScheduleInvariants(sample), { valid: true, errors: [] });

  // Inject an active overlap
  const withOverlap = [
    ...sample,
    makeApt({ id: "bad-overlap", bayId: "bay-1", startMin: 585, durationMin: 30, status: "scheduled" }),
  ];
  const overlapRes = validateScheduleInvariants(withOverlap);
  assert.equal(overlapRes.valid, false);
  assert.ok(overlapRes.errors.some((e) => /overlap/i.test(e)));

  // Inject duplicate in-bay at a non-overlapping time
  const withDupInBay = [
    ...sample,
    makeApt({ id: "bad-inbay", bayId: "bay-1", startMin: 900, durationMin: 30, status: "in-bay" }),
  ];
  const dupRes = validateScheduleInvariants(withDupInBay);
  assert.equal(dupRes.valid, false);
  assert.ok(dupRes.errors.some((e) => /in-bay/i.test(e)));
});

test("computeDailyKpis, getBayBoardSnapshot, filterQueue, getCustomerVehicleHistory, and buildReturnVisitDraft are exact", () => {
  const sample = createSampleAppointments(TODAY);

  // KPIs
  const kpis = computeDailyKpis(sample, TODAY);
  assert.equal(kpis.date, TODAY);
  assert.equal(kpis.totalBooked, 14);
  assert.equal(kpis.completedCount, 3);
  assert.equal(kpis.readyCount, 1);
  assert.equal(kpis.inBayCount, 2);
  assert.equal(kpis.checkedInCount, 3);
  assert.equal(kpis.scheduledCount, 3);
  assert.equal(kpis.noShowCount, 1);
  assert.equal(kpis.cancelledCount, 1);
  assert.equal(kpis.activeCount, 9);
  assert.equal(kpis.baysOccupied, 2);
  assert.equal(kpis.totalBays, 3);
  // Completed revenue: apt-seed-01 ($49) + apt-seed-07 ($89) + apt-seed-11 ($119) = $257
  assert.equal(kpis.completedRevenueUsd, 257);
  // Projected excludes no-show ($74) and cancelled ($89)
  const expectedProjected = sample
    .filter((a) => a.date === TODAY && a.status !== "no-show" && a.status !== "cancelled")
    .reduce((sum, a) => sum + a.priceUsd, 0);
  assert.equal(kpis.projectedRevenueUsd, expectedProjected);
  assert.ok(kpis.nextOpenSlot);

  // 3-Bay Live Board snapshot
  const board = getBayBoardSnapshot(sample, TODAY);
  assert.equal(board.length, 3);
  assert.equal(board[0].bay.id, "bay-1");
  assert.equal(board[0].activeInBay.id, "apt-seed-03");
  assert.equal(board[0].readyVehicle.id, "apt-seed-02");
  assert.equal(board[0].waitingQueue.length, 1);
  assert.equal(board[1].activeInBay.id, "apt-seed-08");
  assert.equal(board[2].activeInBay, null);
  assert.equal(board[2].waitingQueue[0].id, "apt-seed-12");

  // Multi-criteria queue filtering & deterministic chronological sort
  const bySearchDigits = filterQueue(sample, { date: TODAY, search: "2348812" });
  assert.equal(bySearchDigits.length, 1);
  assert.equal(bySearchDigits[0].customerName, "Maya Lin");

  const byBayAndPkg = filterQueue(sample, { date: TODAY, bayId: "bay-2", serviceId: "diesel-oil" });
  assert.equal(byBayAndPkg.length, 1);
  assert.equal(byBayAndPkg[0].id, "apt-seed-08");

  const allToday = filterQueue(sample, { date: TODAY });
  for (let i = 1; i < allToday.length; i += 1) {
    assert.ok(allToday[i].startMin >= allToday[i - 1].startMin);
  }

  // Customer & vehicle history (Maya Lin has 3 visits: today + -42d + -85d)
  const historyByPlate = getCustomerVehicleHistory(sample, { licensePlate: "7klm-412" });
  assert.equal(historyByPlate.customerName, "Maya Lin");
  assert.equal(historyByPlate.visitCount, 3);
  assert.equal(historyByPlate.completedCount, 3);
  assert.equal(historyByPlate.totalSpendUsd, 49 + 49 + 89);
  assert.equal(historyByPlate.appointments[0].date, TODAY); // newest first
  assert.equal(historyByPlate.appointments[2].date, shiftIsoDate(TODAY, -85));

  // Return-visit draft pre-fills customer, vehicle, recent package, and next open slot
  const draft = buildReturnVisitDraft(sample, { licensePlate: "7KLM412" }, TODAY);
  assert.equal(draft.customerName, "Maya Lin");
  assert.equal(draft.customerPhone, "(555) 234-8812");
  assert.equal(draft.vehicleYear, 2021);
  assert.equal(draft.vehicleMake, "Honda");
  assert.equal(draft.vehicleModel, "Civic");
  assert.equal(draft.licensePlate, "7KLM412");
  assert.equal(draft.serviceId, "conventional-oil");
  assert.equal(draft.status, "scheduled");
  assert.equal(detectBayConflict(sample, draft).hasConflict, false);
});

test("findNextOpenSlot and updateAppointment honor status: 'in-bay' on bay-occupied conflicts", () => {
  const sample = createSampleAppointments(TODAY);

  // Sample day has in-bay occupants on bay-1 (apt-seed-03) and bay-2 (apt-seed-08), while bay-3 is open.
  // Moving checked-in apt-seed-04 (bay-1, 10:15 AM) to in-bay must NOT suggest occupied bay-1 or bay-2.
  const openInBaySlot = findNextOpenSlot(sample, {
    date: TODAY,
    preferredBayId: "bay-1",
    preferredStartMin: 615,
    durationMin: 30,
    status: "in-bay",
    excludeId: "apt-seed-04",
  });
  assert.ok(openInBaySlot, "Expected an open bay-3 slot when bay-1 and bay-2 are occupied");
  assert.equal(openInBaySlot.bayId, "bay-3");
  assert.equal(openInBaySlot.sameBay, false);
  assert.equal(
    detectBayConflict(
      sample,
      {
        date: openInBaySlot.date,
        bayId: openInBaySlot.bayId,
        startMin: openInBaySlot.startMin,
        durationMin: 30,
        status: "in-bay",
      },
      { excludeId: "apt-seed-04" },
    ).hasConflict,
    false,
  );

  // updateAppointment trying to switch apt-seed-04 to in-bay on occupied bay-1 returns bay-occupied + open bay-3 slot
  const blockedUpdate = updateAppointment(sample, "apt-seed-04", { status: "in-bay" });
  assert.equal(blockedUpdate.ok, false);
  assert.equal(blockedUpdate.reason, "bay-occupied");
  assert.ok(blockedUpdate.suggestedSlot);
  assert.equal(blockedUpdate.suggestedSlot.bayId, "bay-3");

  // Once bay-3 ALSO has an in-bay occupant, no bay can accept another in-bay vehicle -> null suggestion
  const allThreeBusy = transitionAppointmentStatus(sample, "apt-seed-12", "in-bay");
  assert.equal(allThreeBusy.ok, true);
  const noneOpen = findNextOpenSlot(allThreeBusy.appointments, {
    date: TODAY,
    preferredBayId: "bay-1",
    preferredStartMin: 615,
    durationMin: 30,
    status: "in-bay",
    excludeId: "apt-seed-04",
  });
  assert.equal(noneOpen, null);

  const blockedAllBusy = updateAppointment(allThreeBusy.appointments, "apt-seed-04", { status: "in-bay" });
  assert.equal(blockedAllBusy.ok, false);
  assert.equal(blockedAllBusy.reason, "bay-occupied");
  assert.equal(blockedAllBusy.suggestedSlot, null);
});
