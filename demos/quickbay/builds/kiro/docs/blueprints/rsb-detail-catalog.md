# QuickBay Auto Service

Status: Approved

## Layer 3: Detail

Scope: Catalog part only, covering QuickBay Auto Service's three service bays, assigned technicians, five fixed service packages, operating-window rules, and deterministic local-today sample-day seed generator.

### Catalog (part)

#### 1. Responsibility

Owns the canonical QuickBay Auto Service shop configuration (three service bays with assigned technicians, five fixed-duration and fixed-price service packages, and the 08:00 to 17:30 operating window in 15-minute start increments) plus the deterministic sample-day seed generator anchored to any supplied local `YYYY-MM-DD` date, ensuring every part relies on identical, immutable shop constants and realistic conflict-free initial data.

#### 2. Concepts and states

1. **Service bay record:** an immutable object `{ id, number, name, specialty, technician }` for the three pinned bays:
   1. `bay-1`: Bay 1, `"Express Oil"`, technician `"Marcus Reid"`.
   2. `bay-2`: Bay 2, `"Full Synthetic & Filter"`, technician `"Elena Vance"`.
   3. `bay-3`: Bay 3, `"Multi-Point & Fluids"`, technician `"Devon Brooks"`.
2. **Service package record:** an immutable object `{ id, name, shortName, durationMin, priceUsd, description }` for the five pinned packages:
   1. `conventional-oil`: `"Conventional Oil Change"`, short `"Conventional"`, `25` min, `$49`.
   2. `full-synthetic`: `"Full Synthetic Oil Change"`, short `"Full Synthetic"`, `30` min, `$89`.
   3. `high-mileage`: `"High-Mileage Oil Change"`, short `"High-Mileage"`, `30` min, `$74`.
   4. `diesel-oil`: `"Diesel Oil & Filter"`, short `"Diesel Oil"`, `45` min, `$129`.
   5. `oil-tire-bundle`: `"Oil + Tire Rotation Bundle"`, short `"Oil + Tire"`, `45` min, `$119`.
3. **Shop operating window (`SHOP_HOURS`):** `{ openMin: 480, closeMin: 1050, openLabel: "08:00", closeLabel: "17:30", incrementMin: 15 }` representing 08:00 to 17:30 local time with 15-minute booking increments.
4. **Shop metadata (`SHOP_META`):** `{ name: "QuickBay Auto Service", tagline: "3-Bay Oil Change & Express Maintenance Admin", license: "MIT", subpath: "/demos/quickbay/" }`.
5. **Sample-day seed schedule:** a deterministic array of valid appointment records generated for a supplied local `todayDate` (`YYYY-MM-DD`), containing a realistic active shop day on `todayDate` across all three bays and workflow statuses plus prior completed visits on earlier relative dates (`today - 42 days`, `today - 85 days`, `today - 110 days`, `today + 1 day`) so customer and vehicle history drawers and date navigation work immediately out of the box.

#### 3. Seams

1. UI to Catalog, offers: pure synchronous functions `getShopMeta()`, `getBays()`, `getBayById(id)`, `getServices()`, `getServiceById(id)`, `getShopHours()`, `getValidStartTimes(durationMin)`, and `formatMinutes(min)`; needs: optional package `durationMin` when listing valid booking start times.
2. Scheduler to Catalog, offers: `getBays()`, `getBayById(id)`, `getServices()`, `getServiceById(id)`, `getShopHours()`, `getValidBayIds()`, and `getValidServiceIds()`.
3. Storage to Catalog, offers: `getValidBayIds()`, `getValidServiceIds()`, `getShopHours()`, `getServiceById(id)`, and `createSampleAppointments(todayDate)`; needs: a validated `YYYY-MM-DD` local date string when generating a fresh sample shop day.
4. The site maintainer to Catalog, needs: verified changes to bays, technicians, service packages, pricing, or operating-window rules whenever shop configuration evolves.

#### 4. Rules

1. Realizes vision-3.2. Given the service advisor books a new appointment or edits an existing booking, when they select a date, service bay, start time, and service package, then Catalog supplies the exact fixed `durationMin` and `priceUsd` for the chosen package, the three valid service bays with assigned technicians, and only start times on 15-minute increments where `startMin >= 480` and `startMin + durationMin <= 1050`.
2. Realizes vision-3.5. Given the service advisor wants to preserve shop schedule changes across reloads, transfer a schedule backup, or restore the sample shop day, when they make updates, export or import a backup file, or confirm a reset, then Catalog's `createSampleAppointments(todayDate)` generates a realistic, deterministic, conflict-free schedule anchored to `todayDate` (`YYYY-MM-DD`).
3. Valid start-time computation (`getValidStartTimes(durationMin)`): iterates from `480` (`08:00`) upward by `15` minutes and includes every `startMin` satisfying `startMin + durationMin <= 1050` (`17:30`), producing `08:00` through `17:00` (`37` slots) for `25`-minute and `30`-minute packages and `08:00` through `16:45` (`36` slots) for `45`-minute packages; rejects non-positive or non-finite durations with an empty array.
4. Time formatting (`formatMinutes(min)`): converts integer minutes from midnight into deterministic 12-hour display labels (`"8:00 AM"`, `"12:15 PM"`, `"5:30 PM"`) and `formatTime24(min)` into zero-padded 24-hour strings (`"08:00"`, `"17:30"`).
5. Sample-day seed realism and invariants (`createSampleAppointments(todayDate)`):
   1. Accepts a `YYYY-MM-DD` string (falling back cleanly to a deterministic local-date formatter if omitted only at the caller boundary, and throwing `RangeError` on malformed non-`YYYY-MM-DD` strings).
   2. Produces at least 12 appointments on `todayDate` distributed across `bay-1`, `bay-2`, and `bay-3`, covering all five service packages and all seven workflow statuses (`completed`, `ready`, `in-bay`, `checked-in`, `scheduled`, plus one `no-show` and one `cancelled` to demonstrate terminal states cleanly).
   3. Places at most one `in-bay` appointment in each bay on `todayDate` (specifically one `in-bay` vehicle in `bay-1` and one in `bay-2`, leaving `bay-3` with a `checked-in` vehicle ready for one-click move into bay so evaluators can immediately test stage progression and single-bay occupancy rules).
   4. Guarantees zero overlapping `[startMin, startMin + durationMin)` intervals among active appointments (`scheduled`, `checked-in`, `in-bay`, `ready`) on the same date and bay, and guarantees every seeded `startMin` is a multiple of `15` within `480` to `1050 - durationMin`.
   5. Includes at least 4 completed prior-date service visits linked to returning customers who also have bookings on `todayDate` (matching customer name, phone, and vehicle plate) plus 2 upcoming appointments on `todayDate + 1 day` so both the Customer & Vehicle History drawer and date-navigation controls showcase real multi-visit data immediately.
6. Immutability guarantee: all exported bay records, service package records, and `SHOP_HOURS` are recursively frozen via `Object.freeze`, and `createSampleAppointments(todayDate)` returns fresh mutable appointment objects on every call so callers cannot mutate shared seed templates.

#### 5. Inside

1. Shop bay & technician registry (piece), holding the 3 canonical QuickBay Auto Service bays and assigned technicians.
2. Service package registry (piece), holding the 5 canonical oil change packages with fixed durations and USD prices.
3. Operating-window calculator (piece), computing valid 15-minute start-time slots and human-readable time labels between `08:00` and `17:30`.
4. Dynamic sample-day seed generator (piece), shifting realistic shop appointments, repeat-customer history, and next-day bookings relative to any supplied `YYYY-MM-DD` date.

#### 6. Limits

1. Catalog exposes exactly 3 service bays (`bay-1`, `bay-2`, `bay-3`) and exactly 5 service packages (`conventional-oil`, `full-synthetic`, `high-mileage`, `diesel-oil`, `oil-tire-bundle`) matching the pinned owner names, technicians, durations, and prices (Layer 1, vision-6.2).
2. Every valid booking start time satisfies `startMin >= 480`, `startMin % 15 === 0`, and `startMin + durationMin <= 1050` (Layer 1, vision-6.2).
3. `createSampleAppointments(todayDate)` produces identical output for identical `todayDate` inputs in under 2 ms with zero overlapping active bay slots and at most one `in-bay` vehicle per bay (Layer 1, vision-6.1).
4. Catalog runs cleanly in both Node.js 20+ unit tests and browser ES modules with zero external dependencies and zero DOM references (Layer 1, vision-6.7).

#### 7. Construction

1. Implement Catalog as a zero-dependency ES module (`./src/catalog.mjs`) exporting `SHOP_META`, `SHOP_HOURS`, `BAYS`, `SERVICES`, `getShopMeta`, `getBays`, `getBayById`, `getValidBayIds`, `getServices`, `getServiceById`, `getValidServiceIds`, `getShopHours`, `getValidStartTimes`, `formatMinutes`, `formatTime24`, `shiftIsoDate`, and `createSampleAppointments`. Reason: satisfies static portability and offline deterministic testability without build steps or network fetches (detail.catalog-6.4).
2. Compute relative dates in `shiftIsoDate(isoDate, deltaDays)` using UTC calendar arithmetic (`Date.UTC(year, month - 1, day + deltaDays)`) formatted back to `YYYY-MM-DD` rather than local DST-sensitive millisecond addition. Reason: guarantees deterministic date offsets across daylight saving time transitions and every host time zone (detail.catalog-6.3).
3. Deep-freeze `SHOP_META`, `SHOP_HOURS`, `BAYS`, and `SERVICES` during module initialization, and generate fresh cloned objects with deterministic IDs (`apt-seed-01`, `apt-seed-02`, ...) inside `createSampleAppointments(todayDate)`. Reason: protects shared configuration from accidental mutation while keeping test assertions reproducible (structure-5.1, detail.catalog-6.3).

#### 8. Costs

None.

#### 9. Risks

1. Given a future maintenance edit changes a seeded appointment's start time or package duration, when a visitor resets the app, then the sample shop day could accidentally ship with an overlapping bay slot or out-of-window booking. Severity: Medium. Answered by detail.catalog-4.5 and detail.catalog-6.3.
2. Given date arithmetic runs across a daylight saving time boundary, when computing prior-visit or next-day dates using local timestamps, then a relative date could shift by one day unexpectedly. Severity: Low. Answered by detail.catalog-7.2.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. QuickBay Auto Service operates with uniform hours (`08:00` to `17:30`) across all active schedule dates in this showcase without day-of-week exceptions or holiday closures. Basis: pinned owner decision specifies a single `08:00` to `17:30` local operating window in 15-minute increments. If wrong: `SHOP_HOURS` would expand to a per-weekday schedule map.

#### 12. Decisions

1. Anchor all sample appointments to a caller-supplied `todayDate` (`YYYY-MM-DD`) rather than reading `new Date()` directly inside `createSampleAppointments`. Reason: guarantees 100% deterministic unit tests while letting UI pass the operator's live browser local date at runtime.
2. Seed `bay-1` and `bay-2` with one `in-bay` vehicle each while leaving `bay-3` with a `checked-in` vehicle on `todayDate`. Reason: lets advisors and showcase evaluators immediately inspect both occupied bays (testing the single-in-bay guard) and an open bay ready for one-click progression into `in-bay`.
