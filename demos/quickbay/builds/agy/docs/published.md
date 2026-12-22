# QuickBay Auto Service: Operational Workstation Specification

## Executive Overview

QuickBay Auto Service is a self-contained, zero-backend appointment administration workstation designed for a three-bay express oil change and preventive maintenance shop. Built to demonstrate an Operate-mode daily administration tool generated end-to-end from a three-layer Riftspec Blueprint stack, the application replaces ad-hoc paper schedules and overbooked time slots with a live three-bay floor board, conflict-checked booking, one-click stage progression, daily operational metrics, and customer vehicle history.

The workstation opens immediately onto active shop operations in a Light-Only Cool Grey & Moss earthy theme (clean cool light-grey canvas such as `#f2f4f5`, crisp white card surfaces `#ffffff`, earthy moss/pine green and slate-teal complementary tones such as `#33634a` and `#2c5b66`, warm ochre/stone accents, and dark charcoal ink `#1c2226`) with zero Obsidian tokens and zero dark mode toggle, running identically under `/demos/quickbay/` on `riftspec.com` or at the root of any standalone static HTTP server. All schedule data persists locally in the operator's browser, accompanied by validated JSON backup export, atomic backup import, confirmed sample-day reset, and a built-in static blueprint viewer.

### Scope Boundaries

QuickBay covers front-counter appointment scheduling, live bay occupancy management, customer and vehicle visit history, and local schedule persistence for a three-bay quick-lube operation. It explicitly excludes dark mode or theme toggling, online customer self-booking portals, payment processing or invoicing, SMS or email reminders, parts inventory or purchasing, multi-shop tenant management, staff authentication or payroll, server-side APIs or cloud databases, and real-time multi-device synchronization.

## Users and Operating Context

Three roles interact with QuickBay. Front-counter service advisors operate the workstation throughout the workday to book customers into conflict-free 15-minute slots, check arriving vehicles in, pull vehicles into open bays, mark work ready for pickup, complete visits, and review prior service history. Shop managers scan live bay utilization, active queue pressure, and done-versus-projected daily revenue from the top KPI strip. Showcase visitors arrive from `riftspec.com` to evaluate an Operate-mode administrative interface alongside the verified blueprint files that govern it.

To guarantee that the live floor board feels immediately active on any future date an evaluator opens the demo, initial startup and confirmed resets anchor all twenty-two sample appointments dynamically to the operator's local calendar date rather than shipping frozen historical dates. Bay 1 and Bay 2 start with one vehicle each actively in-bay while Bay 3 holds a checked-in vehicle ready to pull in, allowing immediate testing of both the single-vehicle-in-bay guard and one-click forward progression.

## System Architecture

QuickBay separates operational rules from browser rendering across four isolated modules. Catalog defines fixed shop operating hours, bay assignments, service packages, and deterministic sample-day seeding anchored to a caller-supplied `todayDate` (`YYYY-MM-DD`). Scheduler serves as the single authoritative engine for bay time-slot overlap checks, next-open-slot recovery, seven-stage status lifecycle transitions, daily KPI aggregation, multi-criteria queue filtering, and customer vehicle history lookup. Storage manages all browser-local persistence under `localStorage["quickbay-admin:v1"]`, enforcing strict schema validation and delegating to both Catalog and Scheduler before accepting any imported backup. UI binds these three pure, DOM-free modules to the responsive sidebar shell, live bay board, semantic queue table, native `<dialog>` workflows, and static blueprint viewer.

## Shop Operations and Capabilities

### Bays, Hours, and Service Packages

The shop operates Monday through Saturday from `08:00` to `17:30` local time on a 15-minute start-time grid. Every valid booking satisfies a start time at or after minute `480` (`08:00`), aligned to 15-minute increments, with its service end time finishing at or before minute `1050` (`17:30`).

| Bay | Specialty | Assigned Technician |
| --- | --- | --- |
| Bay 1 | Express Oil | Marcus Reid |
| Bay 2 | Full Synthetic & Filter | Elena Vance |
| Bay 3 | Multi-Point & Fluids | Devon Brooks |

Five fixed-duration, fixed-price maintenance packages govern slot duration and daily revenue projections:

| Service Package | Duration | Price (USD) |
| --- | --- | --- |
| Conventional Oil Change | 25 min | $49 |
| Full Synthetic Oil Change | 30 min | $89 |
| High-Mileage Oil Change | 30 min | $74 |
| Diesel Oil & Filter Service | 45 min | $129 |
| Oil Change + Tire Rotation Bundle | 45 min | $119 |

### Conflict-Checked Booking and Next-Open-Slot Recovery

Scheduler evaluates active time windows as half-open intervals `[startMin, startMin + durationMin)` across active appointments (`scheduled`, `checked-in`, `in-bay`, and `ready`). Back-to-back bookings where one service ends exactly as the next begins are allowed, while any partial overlap—such as a `09:15` booking colliding with a 25-minute `09:00–09:25` service—is rejected with 100% determinism. Terminal states (`completed`, `no-show`, and `cancelled`) never block bay capacity and never inflate projected revenue.

Whenever an advisor attempts to save a conflicting booking, the modal displays the blocking conflict clearly and invokes Scheduler's next-open-slot search. Recovery prioritizes the earliest conflict-free slot on the requested bay at or after the requested start time, then searches alternate bays at or after that time, and finally checks earlier open openings on the same date—allowing one-click "Use Next Open Slot" recovery without retyping customer details.

### Seven-Stage Floor Lifecycle and Physical Bay Guard

Appointments progress cleanly through `scheduled`, `checked-in`, `in-bay`, `ready`, and `completed`, with `no-show` and `cancelled` available as terminal exits. Primary floor-board buttons drive forward progression in one click, while controlled backward corrections (`checked-in` to `scheduled`, `in-bay` to `checked-in`, and `ready` to `in-bay`) let advisors undo accidental counter clicks without breaking terminal immutability. Once an appointment reaches `completed`, `no-show`, or `cancelled`, it is permanently closed; returning customers start a fresh booking via "Book Return Visit" rather than reopening historical records.

Because an early-arriving customer scheduled for later in the day can be checked in while another vehicle still occupies the lift, Scheduler enforces a dedicated physical single-vehicle-in-bay guard independently of scheduled time slots. No transition into `in-bay` can succeed on any bay that already holds an `in-bay` vehicle.

### Customer History, Queue Filtering, and Persistence Safety

Selecting any customer opens a native slide-over `<dialog>` aggregating their vehicles, total completed visits, cumulative spend, chronological visit timeline, and a one-click "Book Return Visit" button that pre-fills the booking dialog with their contact and vehicle information. All scheduling, filtering, KPI calculations, and history lookups run synchronously in under 5 ms across up to 500 appointments.

Storage writes exclusively to `localStorage["quickbay-admin:v1"]` as `{ version: 1, appointments }` and never reads or writes `riftspec-v3-theme`. Persisted and imported records enforce strict field bounds: up to 250 appointments, 80 characters for customer name, 20 for phone, 40 each for vehicle make and model, 16 for license plate, and 280 for service notes. Backup imports enforce a 65,536-byte (64 KB) pre-parse UTF-8 cap, reject `__proto__`, `constructor`, or `prototype` payloads without polluting `Object.prototype`, and reject any backup containing overlapping active bay slots or duplicate `in-bay` vehicles atomically rather than silently dropping bookings. Private-mode `SecurityError` and `QuotaExceededError` failures degrade gracefully to in-memory operation, and schedule resets require both dialog confirmation and an explicit Storage confirmation guard.

### Operate-Mode Interface, Accessibility, and Security

QuickBay opens directly into its persistent left sidebar, live KPI strip, three-bay board, and searchable schedule queue without marketing hero chrome. On desktop viewports (`>= 768px`), the schedule queue renders as a scannable semantic `<table>`, transitioning cleanly into stacked cards below `768px` to maintain zero horizontal overflow from `320px` through `1440px`. Desktop fine-pointer controls meet `>= 24×24px` sizing while mobile and coarse-pointer controls meet `>= 44×44px` touch sizing, with visible `2px` `:focus-visible` outlines, keyboard shortcuts (`N` for new booking, `/` for search), focus return on native `<dialog>` dismissal, clean `prefers-reduced-motion` handling, and crisp `forced-colors` boundaries.

The Light-Only Cool Grey & Moss earthy theme lets the implementer decide exact complementary earthy tints and visual styling while avoiding Obsidian tokens, dark mode toggles, and `riftspec-v3-theme` storage coupling, and is verified across all 53 light-mode WCAG 2.1 AA (`>= 4.5:1` normal text, `>= 3:1` large text) and 1.4.11 (`>= 3:1` control borders and focus rings) contrast pairs via `riftspec-interfaces-verify.mjs --theme-css theme.css --mode light` with a `:root` no-JS fallback. Every dynamic DOM node across the main workstation and `./blueprints.html` viewer is constructed strictly via `document.createElement` and `textContent`, with zero occurrences of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function`, and zero external CDN requests or root-anchored `/assets/` paths.

## Economics, Risk Posture, and Governance

Hosted as static client-side files with zero backend servers, databases, or external API dependencies, QuickBay runs at 0 USD per month in incremental runtime cost at any usage volume.

High-severity operational and security risks—bay double-booking, early-arrival lift collisions, malicious or oversized backup imports, and stored XSS in customer notes or license plates—are mitigated at the pure-module boundary and enforced by automated offline unit tests, UI contract tests, WCAG contrast verification, and strict blueprint linting. Relative `./` asset loading prevents broken subpaths across standalone deployments, while `file://` fetch failures in the blueprint viewer surface clear recovery guidance instead of blank screens.

## Open Items

All operational rules, shop constants, interface standards, and security boundaries are pinned in the approved blueprint stack, with zero open items pending owner confirmation.
