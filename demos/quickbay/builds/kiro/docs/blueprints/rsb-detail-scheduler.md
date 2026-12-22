# QuickBay Auto Service

Status: Approved

## Layer 3: Detail

Scope: Scheduler part only, covering appointment schema invariants, bay time-slot overlap conflict detection, single-in-bay enforcement, next-open-slot suggestions, valid appointment status state machine, live daily KPI calculation, multi-criteria queue filtering, and customer and vehicle history aggregation.

### Scheduler (part)

#### 1. Responsibility

Owns the deterministic appointment scheduling engine: validates booking inputs and operating-window bounds, detects active bay time-slot overlaps, prevents two vehicles from simultaneously occupying the same bay in `in-bay` status, computes next open slots, enforces the seven-status appointment lifecycle state machine, calculates live daily shop KPIs, filters and sorts the schedule queue, and aggregates customer and vehicle service history.

#### 2. Concepts and states

1. **Appointment record:** a structured object `{ id, date, bayId, serviceId, startMin, durationMin, priceUsd, status, customerName, customerPhone, vehicleYear, vehicleMake, vehicleModel, licensePlate, notes, createdAt, updatedAt }` where `date` is `YYYY-MM-DD`, `startMin` is integer minutes from midnight, and `durationMin` and `priceUsd` derive from Catalog's `serviceId` (preserving recorded `priceUsd` on historical `completed` visits if needed).
2. **Status set and classification:**
   1. Active (slot-reserving) statuses: `ACTIVE_STATUSES = ["scheduled", "checked-in", "in-bay", "ready"]`.
   2. Terminal (slot-releasing) statuses: `TERMINAL_STATUSES = ["completed", "no-show", "cancelled"]`.
   3. Complete ordered status list: `ALL_STATUSES = ["scheduled", "checked-in", "in-bay", "ready", "completed", "no-show", "cancelled"]`.
3. **Valid status transitions (`ALLOWED_TRANSITIONS`):**
   1. `scheduled` -> `["checked-in", "no-show", "cancelled"]` (primary 1-click next stage: `checked-in`).
   2. `checked-in` -> `["in-bay", "scheduled", "no-show", "cancelled"]` (primary 1-click next stage: `in-bay`).
   3. `in-bay` -> `["ready", "checked-in", "cancelled"]` (primary 1-click next stage: `ready`).
   4. `ready` -> `["completed", "in-bay"]` (primary 1-click next stage: `completed`).
   5. `completed` -> `[]` (terminal).
   6. `no-show` -> `[]` (terminal).
   7. `cancelled` -> `[]` (terminal).
4. **Conflict check result:** `{ hasConflict: boolean, reason: "overlap" | "bay-occupied" | "out-of-hours" | "invalid-increment" | "invalid-input" | null, conflicts: Appointment[], message: string }`.
5. **Next-open-slot suggestion:** `{ date, bayId, startMin, endMin, sameBay: boolean } | null` returned by `findNextOpenSlot`, plus `findNextOpenSlots` returning an array of available options across bays.
6. **Daily KPI summary:** `{ date, totalBooked, activeCount, scheduledCount, checkedInCount, inBayCount, readyCount, completedCount, noShowCount, cancelledCount, baysOccupied, totalBays, completedRevenueUsd, projectedRevenueUsd, nextOpenSlot }` where `projectedRevenueUsd` sums `priceUsd` across `scheduled`, `checked-in`, `in-bay`, `ready`, and `completed` appointments on `date` (excluding `no-show` and `cancelled`).
7. **Queue filter criteria:** `{ date, search, bayId, status, serviceId }` where omitted fields default to unfiltered (`search: ""`, `bayId: "all"`, `status: "all"`, `serviceId: "all"`).
8. **Customer & vehicle history summary:** `{ customerName, customerPhone, vehicles: string[], visitCount, completedCount, totalSpendUsd, lastVisitDate, lastServiceId, appointments: Appointment[] }`.

#### 3. Seams

1. UI to Scheduler, offers: pure functions `validateAppointmentInput(draft)`, `detectBayConflict(appointments, candidate, opts)`, `findNextOpenSlot(appointments, query)`, `canTransitionStatus(fromStatus, toStatus)`, `getNextPrimaryStatus(status)`, `transitionAppointmentStatus(appointments, id, toStatus, nowIso)`, `upsertAppointment(appointments, draft, nowIso)`, `getBayBoardSnapshot(appointments, date)`, `computeDailyKpis(appointments, date)`, `filterQueue(appointments, criteria)`, `getCustomerVehicleHistory(appointments, target)`, and `buildReturnVisitDraft(appointments, target, todayDate)`; needs: current appointment list, draft inputs, filter criteria, or transition targets.
2. Scheduler to Catalog, needs: `getBays()`, `getBayById(id)`, `getServiceById(id)`, `getShopHours()`, and `getValidStartTimes(durationMin)` from structure-5.1 to enforce durations, prices, bay IDs, and operating-window bounds.
3. Storage to Scheduler, offers: `validateScheduleInvariants(appointments)` returning `{ valid: boolean, errors: string[] }` to verify imported appointment collections contain zero overlapping active bay slots and zero duplicate `in-bay` vehicles on any bay and date.

#### 4. Rules

1. Realizes vision-3.1. Given the service advisor is running the active shop day across three service bays, when they inspect the live bay board and advance a vehicle through check-in, in-bay service, ready for pickup, and completion, then `transitionAppointmentStatus` verifies `toStatus` is permitted by `ALLOWED_TRANSITIONS`, blocks moving any appointment to `in-bay` if another appointment on the same `date` and `bayId` already holds status `in-bay` (returning `{ ok: false, reason: "bay-occupied", conflict, error }`), and on success returns `{ ok: true, appointments, appointment }` without mutating input arrays.
2. Realizes vision-3.2. Given the service advisor books a new appointment or edits an existing booking, when they select a date, service bay, start time, and service package, then `detectBayConflict` checks that `startMin` is a 15-minute increment inside `[480, 1050 - durationMin]` and checks every active appointment (`scheduled`, `checked-in`, `in-bay`, `ready`) on the same `date` and `bayId` (excluding `candidate.id` when editing) for half-open interval overlap `a.startMin < b.endMin && b.startMin < a.startMin + a.durationMin`, while `findNextOpenSlot` locates the earliest non-conflicting 15-minute slot on that `date` (preferring the requested `bayId` at or after `preferredStartMin`, then checking the remaining bays in bay order, and finally checking earlier slots on that date if later slots are full).
3. Realizes vision-3.3. Given the service advisor needs to locate a customer booking or gauge daily shop load, when they switch dates, search by customer, phone, vehicle, or plate, or filter by bay, status, or service package, then `filterQueue` evaluates all active criteria as a logical AND and returns matching appointments sorted deterministically by `date` ascending, `startMin` ascending, `bayId` ascending, and `id` ascending, while `computeDailyKpis` calculates exact status counts, bay occupancy (`baysOccupied` of `3`), `completedRevenueUsd`, `projectedRevenueUsd`, and `nextOpenSlot`.
4. Realizes vision-3.4. Given a returning customer calls or arrives at the counter, when the service advisor opens that customer and vehicle history panel and starts a return visit, then `getCustomerVehicleHistory` matches appointments sharing the normalized `licensePlate` (uppercased, stripped of spaces and hyphens when non-empty) or matching normalized `customerPhone` digits (at least 7 digits) or case-insensitive trimmed `customerName`, sorts matching visits newest-first (`date` descending, `startMin` descending), computes `visitCount`, `completedCount`, and `totalSpendUsd` (summing `completed` visits), and `buildReturnVisitDraft` returns a pre-filled draft carrying `customerName`, `customerPhone`, `vehicleYear`, `vehicleMake`, `vehicleModel`, `licensePlate`, most recent `serviceId`, and the earliest open slot on `todayDate`.
5. Active vs. terminal conflict scope: appointments with terminal statuses (`completed`, `no-show`, `cancelled`) never trigger time-slot overlap conflicts or `in-bay` occupancy blocks, so freed slots immediately become available for rebooking.
6. Booking input validation (`validateAppointmentInput(draft)`): requires valid `YYYY-MM-DD` `date`, valid Catalog `bayId` and `serviceId`, valid `startMin` (`>= 480`, `startMin % 15 === 0`, `startMin + durationMin <= 1050`), non-empty trimmed `customerName` (1 to 80 chars), valid `customerPhone` (7 to 20 chars containing at least 7 digits and only `[0-9+().\-\s]`), valid `vehicleYear` (integer `1950` to `2035`), non-empty `vehicleMake` and `vehicleModel` (each 1 to 40 chars), optional `licensePlate` (0 to 16 chars), and optional `notes` (0 to 280 chars).
7. Upsert atomicity (`upsertAppointment`): validates `draft` via `validateAppointmentInput`, derives `durationMin` and `priceUsd` from Catalog's `serviceId`, checks `detectBayConflict` (including the single-in-bay check when `status === "in-bay"`), rejects invalid or conflicting drafts with `{ ok: false, error, conflict }` leaving the appointment list unchanged, and otherwise returns `{ ok: true, appointments, appointment }` with a new unique ID when creating or updated fields when editing.
8. Live bay board snapshot (`getBayBoardSnapshot(appointments, date)`): returns one ordered entry per Catalog bay (`bay-1`, `bay-2`, `bay-3`) containing `{ bay, activeInBay, readyVehicle, waitingQueue, upcomingQueue, completedCount, totalCount }`, where `activeInBay` is the single `in-bay` appointment (or `null`), `readyVehicle` is the earliest `ready` appointment (or `null`), `waitingQueue` holds `checked-in` appointments sorted by `startMin`, and `upcomingQueue` holds `scheduled` appointments sorted by `startMin`.
9. Schedule invariant check (`validateScheduleInvariants(appointments)`): scans an entire appointment array across all dates and bays and reports every active half-open interval overlap and every date/bay pair holding more than one `in-bay` appointment.
10. Queue text search matching: trims `search` and matches case-insensitively as a substring against `customerName`, `customerPhone`, normalized phone digits, `vehicleYear` string, `vehicleMake`, `vehicleModel`, combined vehicle string (`"YYYY Make Model"`), `licensePlate`, `notes`, and Catalog package name.

#### 5. Inside

1. Input and invariant validator (piece), validating appointment fields, Catalog references, operating-window bounds, and full-schedule invariants.
2. Conflict and slot-search engine (piece), executing half-open `[startMin, endMin)` overlap detection, single-in-bay occupancy guards, and deterministic next-open-slot lookup.
3. Lifecycle state machine (piece), enforcing `ALLOWED_TRANSITIONS`, primary next-stage mapping, and immutable transition updates.
4. KPI, bay board, queue, and history projector (piece), computing live daily counts, revenue totals, 3-bay board snapshots, multi-criteria filtered queues, and customer vehicle visit histories.

#### 6. Limits

1. Overlap detection and `in-bay` occupancy enforcement achieve 100% rejection of conflicting active bookings and simultaneous same-bay `in-bay` states, while allowing adjacent back-to-back bookings where `a.endMin === b.startMin` (Layer 1, vision-6.1).
2. No invalid status transition outside `ALLOWED_TRANSITIONS` can succeed, and terminal statuses (`completed`, `no-show`, `cancelled`) never accept further transitions (Layer 1, vision-6.1).
3. All scheduling, conflict checks, slot search, filtering, KPI aggregation, and history lookups run synchronously in under 5 ms on up to 500 appointments with zero network calls and zero DOM references (Layer 1, vision-6.7).
4. Scheduler produces identical results for identical inputs across Node.js 20+ unit tests and modern browsers with zero external dependencies (Layer 1, vision-6.7).

#### 7. Construction

1. Implement Scheduler as a zero-dependency ES module (`./src/scheduler.mjs`) importing read-only shop configuration from `./catalog.mjs` and exporting `ACTIVE_STATUSES`, `TERMINAL_STATUSES`, `ALL_STATUSES`, `ALLOWED_TRANSITIONS`, `getNextPrimaryStatus`, `canTransitionStatus`, `validateAppointmentInput`, `detectBayConflict`, `findNextOpenSlot`, `findNextOpenSlots`, `validateScheduleInvariants`, `upsertAppointment`, `transitionAppointmentStatus`, `getBayBoardSnapshot`, `computeDailyKpis`, `filterQueue`, `getCustomerVehicleHistory`, and `buildReturnVisitDraft`. Reason: satisfies deterministic offline testing and strict module separation (structure-11.1, structure-11.2, detail.scheduler-6.4).
2. Represent every active time slot as a half-open integer minute interval `[startMin, startMin + durationMin)` and test overlap strictly as `a.startMin < b.endMin && b.startMin < a.endMin`. Reason: avoids floating-point or timezone bugs and permits clean back-to-back bookings such as `09:00–09:30` followed immediately by `09:30–10:00` (detail.scheduler-6.1).
3. Generate new appointment IDs deterministically when an optional `idGenerator` is injected in tests, defaulting in browser runtime to `"apt-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6)`. Reason: keeps unit tests reproducible without coupling production IDs to a counter that resets across reloads (detail.scheduler-6.4).

#### 8. Costs

None.

#### 9. Risks

1. Given a 25-minute package (`conventional-oil`, e.g., `09:00–09:25`) sits on a bay, when a naive overlap checker compares only start times instead of `[startMin, startMin + durationMin)`, then a `09:15` booking would collide with the active `09:00` service. Severity: High. Answered by detail.scheduler-4.2 and detail.scheduler-7.2.
2. Given an early-arriving customer scheduled for `11:00` checks in at `10:15` while the `10:00` vehicle is still `in-bay` on Bay 1, when an advisor clicks "Move to Bay" on the `11:00` booking, then checking only time-slot overlap would miss the physical bay collision. Severity: High. Answered by detail.scheduler-4.1 and detail.scheduler-6.1.
3. Given an advisor cancels or marks a booking as `no-show`, when KPI revenue or conflict logic accidentally includes terminal states, then projected revenue is inflated and the freed slot remains blocked. Severity: Medium. Answered by detail.scheduler-2.6, detail.scheduler-4.3, and detail.scheduler-4.5.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. Customer phone numbers or license plates reliably link returning visits for the same household or vehicle within a single shop without requiring a separate customer table. Basis: quick-lube front counters identify returning vehicles primarily by plate, phone number, or customer name. If wrong: a dedicated normalized customer and vehicle entity store would be added.

#### 12. Decisions

1. Keep `completed`, `no-show`, and `cancelled` strictly terminal and use "Book Return Visit" (or creating a new booking) for follow-up visits rather than reopening closed records. Reason: preserves accurate historical visit logs, revenue accounting, and clean one-way operational audit trails.
2. Allow backward step corrections among active floor states (`checked-in` -> `scheduled`, `in-bay` -> `checked-in`, `ready` -> `in-bay`) while keeping primary one-click buttons strictly forward (`scheduled` -> `checked-in` -> `in-bay` -> `ready` -> `completed`). Reason: lets advisors fix an accidental click at the counter without weakening terminal immutability or single-in-bay safety.
3. Search for the next open slot on the advisor's requested bay at or after the requested start time first, then across other bays at or after that time, and finally earlier open slots on the same date. Reason: respects technician and bay specialty preferences while maximizing same-day booking recovery.
