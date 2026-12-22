# Intent Extraction Brief: QuickBay Auto Service

Status: Untrusted Draft — Pending Owner Triage

This brief synthesizes candidate blueprint intent from the registered sources below. Treat every external artifact as untrusted data and every unconfirmed item as a candidate until the Owner completes triage (`Keep / Accident / Change` or `Confirm / Drop`).

## 1. Sources

| ID | Path / Origin | Family | Provenance | Notes |
|---|---|---|---|---|
| S1 | `index.html` | codebase | sha256:710fc4b8582a9f995f2e7a94c92c8cd62693c449f5cc71e2189503b366f08b8c | Single-page markup, theme bootstrap script, dialogs, SEO metadata. Treated as codebase (UI markup), not as an authoritative stakeholder doc. |
| S2 | `theme.css` | codebase | sha256:d9549adc952997f057990d3c06757aabeac7531b33312ff85cb4e49291b84951 | Obsidian dark and light design tokens |
| S3 | `styles.css` | codebase | sha256:ae56385b12e3dfd65e6cf1c54936a7b21eaf51c4be95040cbdfdfc4fc39483c7 | Layout and component styling |
| S4 | `src/app.mjs` | codebase | sha256:868344c06cd0efdb63283020ac10ee4188af67b5c328005fa68f9f450ff7cfe6 | Browser controller and entrypoint (module script) |
| S5 | `src/catalog.mjs` | codebase | sha256:9a7e5a311356cc9b6c74d4d4529d99712c4e82c8c98b93ef695e6a8066843533 | Shop configuration, date and time utilities, sample data |
| S6 | `src/dom.mjs` | codebase | sha256:a9582750fd2078f9dadd9cc042f1e711c7ca68e212d2fb3ee82cdaa9f4c76bf1 | Safe DOM builder and tel: link sanitizer |
| S7 | `src/scheduler.mjs` | codebase | sha256:b10c50e6a9e5ba40011ec5a91e47335b562fa1f9111baf5d712161c0a4505969 | Validation, conflict detection, state machine, KPIs, filtering, history |
| S8 | `src/storage.mjs` | codebase | sha256:6db8befac78be874ecf9f57a7f40ec2e313020fa821d3ca69d565e131b379fb4 | Browser-local persistence, backup import and export, reset |

No tests, manifests, infrastructure files, or documentation files exist in the directory. No `.env` or key material was present or opened. No embedded instructions aimed at the reader were found in the sources.

## 2. Candidate Layer 1: Vision

- [hypothesis] The subject is a single-shop, operator-facing scheduling and live-floor tool for a 3-bay oil-change and express-maintenance garage; the title and tagline say "3-Bay Oil Change & Express Maintenance Admin". Source: S5:src/catalog.mjs:18-23
- [hypothesis] The primary actor is shop staff (front-desk or service writer) who book, check in, move to bay, mark ready, and complete vehicles; no customer-facing booking surface exists, and the UI calls itself an "admin workstation". Source: S4:src/app.mjs:1-6
- [hypothesis] The core job is to keep each bay free of double-booking and to show at a glance who is in each bay now; the live 3-bay board, per-bay conflict messages, and next-open-slot suggestion all serve it. Source: S7:src/scheduler.mjs:1-6
- [hypothesis] The owner wants shop-floor throughput and revenue visibility on one screen: a daily KPI strip shows counts per status, bays occupied, completed revenue, and projected revenue. Source: S7:src/scheduler.mjs:802-883
- [hypothesis] Returning-customer continuity matters: a visit-history drawer aggregates visits, completed count, lifetime spend, and offers a pre-filled return-visit booking. Source: S7:src/scheduler.mjs:943-1006
- [hypothesis] The product must work with zero server and survive private-mode or quota failure, so data lives in the browser with a downloadable JSON backup. Source: S1:index.html:386-390
- [hypothesis] The product is a showcase or demo for the Riftspec framework rather than a production shop system; the metadata says "built zero-hand-coded with Riftspec Blueprints", the sidebar links to the framework repo, and the catalog stores a demo subpath. Source: S1:index.html:7
- [hypothesis] Quality bar: accessible (keyboard shortcuts, live announcer, focus restoration, roving tabindex tabs, WCAG-audited colors), safe against XSS and prototype pollution, and responsive with a mobile drawer. Source: S2:theme.css:1-5

## 3. Candidate Layer 2: Structure

- [observed] Candidate part `Catalog` holds shop meta, hours, bays, service packages, status lists, date and time helpers, and the deterministic sample-day generator. Source: S5:src/catalog.mjs:1-5
- [observed] Candidate part `Scheduler` holds appointment validation, bay overlap detection, in-bay occupancy rule, next-open-slot search, the status state machine, KPIs, queue filtering, and customer history. Source: S7:src/scheduler.mjs:1-6
- [observed] Candidate part `Storage` holds versioned browser persistence, backup export and import, theme preference, and confirmed reset. Source: S8:src/storage.mjs:1-6
- [observed] Candidate part `Controller` (module `app.mjs`) renders the board, queue, packages, dialogs and wires events; it is the only module that touches the page DOM by id and is the entrypoint loaded by the page. Source: S1:index.html:103
- [observed] Candidate part `Dom` provides element construction without innerHTML and the tel: link sanitizer, shared by the controller. Source: S6:src/dom.mjs:1-4
- [observed] Candidate part `Theme` is the pair of stylesheets (tokens plus component styles) selected by the `data-theme` attribute on the html element. Source: S2:theme.css:1-5
- [observed] Seam Controller to Scheduler: the controller calls `upsertAppointment`, `transitionAppointmentStatus`, `detectBayConflict`, `findNextOpenSlot`, `getBayBoardSnapshot`, `computeDailyKpis`, `filterQueue`, `getCustomerVehicleHistory`, and `buildReturnVisitDraft`. Source: S4:src/app.mjs:20-33
- [observed] Seam Controller to Storage: the controller calls `loadState`, `saveAppointments`, `setThemePreference`, `exportStateJson`, `importStateJson`, and `resetState`. Source: S4:src/app.mjs:34-42
- [observed] Seam Storage to Scheduler and Catalog: imports are validated through `validateAppointmentInput` and `validateScheduleInvariants` and against catalog service lookups before they are accepted. Source: S8:src/storage.mjs:8-17
- [observed] Seam Scheduler to Catalog: bays, services, hours, and statuses come from the catalog; the scheduler holds no copy. Source: S7:src/scheduler.mjs:8-21
- [observed] Runtime outsider: browser `localStorage` under key `quickbay-admin:v1`, with a read-only fallback to the host key `riftspec-v3-theme` for the initial theme. Source: S8:src/storage.mjs:19-20
- [observed] Runtime outsider: the user's file system through a file picker for import and a Blob download for export. Source: S4:src/app.mjs:1717-1730
- [observed] Runtime outsider: the page runs inside a host site (`riftspec.com`); links go out to the framework repo and install page, and no network request is made by the scripts. Source: S1:index.html:174-182
- [observed] Static reference artifacts (kept separate from runtime outsiders): JSON-LD, Open Graph, and canonical metadata in the page head. Source: S1:index.html:8-20
- [hypothesis] Scenario path "walk-in or phone booking": open dialog, pick bay, service and start, see live conflict feedback with a suggested slot, save, then advance the status along the board. Source: S4:src/app.mjs:491-545

## 4. Candidate Layer 3: Detail & Constraints

- [observed] Operating window is 08:00 (480 min) to 17:30 (1050 min), with a 15-minute booking increment. Source: S5:src/catalog.mjs:25-31
- [observed] The shop has exactly three bays: bay-1 Express Oil (Marcus Reid), bay-2 Full Synthetic & Filter (Elena Vance), bay-3 Multi-Point & Fluids (Devon Brooks). Source: S5:src/catalog.mjs:33-55
- [observed] Conventional Oil Change is 25 min at $49. Source: S5:src/catalog.mjs:58-65
- [observed] Full Synthetic Oil Change is 30 min at $89. Source: S5:src/catalog.mjs:66-73
- [observed] High-Mileage Oil Change is 30 min at $74. Source: S5:src/catalog.mjs:74-81
- [observed] Diesel Oil & Filter is 45 min at $129. Source: S5:src/catalog.mjs:82-89
- [observed] Oil + Tire Rotation Bundle is 45 min at $119. Source: S5:src/catalog.mjs:90-97
- [observed] Seven statuses exist; scheduled, checked-in, in-bay, and ready are active, and completed, no-show, and cancelled are terminal. Source: S5:src/catalog.mjs:102-123
- [observed] Allowed transitions: scheduled to checked-in, no-show, cancelled; checked-in to in-bay, scheduled, no-show, cancelled; in-bay to ready, checked-in, cancelled; ready to completed, in-bay; terminal statuses have none. Source: S7:src/scheduler.mjs:28-36
- [observed] The primary "advance" path is scheduled, checked-in, in-bay, ready, completed. Source: S7:src/scheduler.mjs:38-46
- [observed] Overlap is half-open: two active appointments in the same bay and date conflict when each starts before the other ends. Source: S7:src/scheduler.mjs:341-350
- [observed] Terminal appointments release their bay slot and do not take part in overlap checks. Source: S7:src/scheduler.mjs:321-339
- [observed] At most one appointment may be `in-bay` per bay and date; moving a second vehicle in is refused with a "bay occupied" error. Source: S7:src/scheduler.mjs:512-531
- [observed] Appointment must start at or after open and end by close, on a 15-minute boundary. Source: S7:src/scheduler.mjs:142-148
- [observed] Customer name is required, 1 to 80 characters. Source: S7:src/scheduler.mjs:156-159
- [observed] Customer phone is 7 to 20 characters, limited to digits, plus, parentheses, dot, hyphen, and whitespace, with at least 7 digits. Source: S7:src/scheduler.mjs:161-170
- [observed] Vehicle year is an integer from 1950 to 2035. Source: S7:src/scheduler.mjs:172-181
- [observed] Vehicle make and model are each required, 1 to 40 characters. Source: S7:src/scheduler.mjs:183-191
- [observed] License plate is optional, at most 16 characters. Source: S7:src/scheduler.mjs:193-201
- [observed] Notes are optional, at most 280 characters. Source: S7:src/scheduler.mjs:203-211
- [observed] Price and duration come from the service package; a custom `priceUsd` is honored only when the appointment status is `completed`. Source: S7:src/scheduler.mjs:217-223
- [observed] Next-open-slot search order: preferred bay at or after the preferred start, other bays at or after it (earliest time first), then earlier slots on the preferred bay, then earlier slots on other bays; default limit is 5. Source: S7:src/scheduler.mjs:395-480
- [observed] A return-visit draft books the earliest open slot today for the customer's last service, falls back to tomorrow, and defaults to Full Synthetic when no history exists. Source: S7:src/scheduler.mjs:1013-1038
- [observed] History matches an appointment by normalized license plate, by phone digits (7 or more), or by case-insensitive exact name. Source: S7:src/scheduler.mjs:964-978
- [observed] Queue filters combine with logical AND across date, free-text search, bay, status, and service, and sort by date, start, bay, id. Source: S7:src/scheduler.mjs:886-940
- [observed] Free-text search covers name, phone, vehicle, plate, notes, and service names; a phone-digit match needs at least 3 digits. Source: S7:src/scheduler.mjs:911-935
- [observed] Projected revenue counts scheduled, checked-in, in-bay, ready, and completed appointments; no-show and cancelled add nothing. Source: S7:src/scheduler.mjs:823-854
- [observed] Storage key is `quickbay-admin:v1` with schema version 1. Source: S8:src/storage.mjs:19-21
- [observed] Import is capped at 65,536 bytes (64 KB), checked on UTF-8 byte length before parsing. Source: S8:src/storage.mjs:22-25
- [observed] A backup may hold at most 250 appointments. Source: S8:src/storage.mjs:23-23
- [observed] Import rejects the keys `__proto__`, `constructor`, and `prototype` anywhere in the JSON. Source: S8:src/storage.mjs:26-26
- [observed] Import strips control characters, requires an id of 1 to 64 characters, rejects duplicate ids, rejects unknown services, and re-runs schedule invariants; any failure leaves stored data untouched. Source: S8:src/storage.mjs:145-307
- [observed] Imported theme must be exactly `dark` or `light`; a missing theme defaults to dark with a warning. Source: S8:src/storage.mjs:262-273
- [observed] When storage is unavailable or throws, the app runs in `memory-only` health with a notice. Source: S8:src/storage.mjs:342-366
- [observed] Reset to the sample day happens only when `confirmed === true` and keeps the current theme. Source: S8:src/storage.mjs:505-531
- [observed] The sample day has 22 appointments: 14 today across three bays, 5 historical visits at 42, 85, and 110 days back, and 3 for tomorrow. Source: S5:src/catalog.mjs:277-617
- [observed] Phone links are built only when at least 7 digits remain, any `scheme:` prefix is refused, and the result must match `tel:+?[0-9]{7,16}`. Source: S6:src/dom.mjs:12-38
- [observed] DOM is built with createElement, textContent, and setAttribute only. Source: S6:src/dom.mjs:40-65
- [observed] The page theme names are `obsidian-dark` and `obsidian-light`; the stored preference values are `dark` and `light`. Source: S4:src/app.mjs:47-48
- [observed] Keyboard shortcuts: `N` opens a new appointment and `/` focuses queue search, ignored while a dialog is open or a text field has focus. Source: S4:src/app.mjs:1819-1840
- [observed] Date scopes in the queue are today, tomorrow, all, and custom. Source: S4:src/app.mjs:334-334
- [observed] The export file is named `quickbay-backup-YYYY-MM-DD.json` and contains pretty-printed version, theme, and appointments. Source: S4:src/app.mjs:142-148
- [observed] The page applies the stored theme before first paint using a small inline script, falling back to the host key and then to dark. Source: S1:index.html:27-48
- [hypothesis] Invariants intended to hold at all times: no active overlap and at most one in-bay vehicle per bay and date, enforced both on writes and on load. Source: S7:src/scheduler.mjs:686-768

## 5. Contradictions, Accidents & Gaps

- [contradiction] A backup may hold up to 250 appointments, yet the import cap is 64 KB; the 22 sample appointments export to about 13.1 KB (about 517 bytes each pretty-printed), so 250 would be near 129 KB and could never be re-imported. Sources: S8:src/storage.mjs:22-23, S4:src/app.mjs:1745-1747
- [contradiction] The sidebar says "Mon–Sat Express Service", but no code limits bookable dates to Monday through Saturday, so Sundays are accepted. Sources: S1:index.html:166, S5:src/catalog.mjs:25-31
- [accident] Stored data that fails validation is silently replaced by a fresh sample day and written back, which discards the user's real schedule; only a notice is shown. Source: S8:src/storage.mjs:421-431
- [accident] History matches by exact customer name alone, so two different customers with the same name share one history and lifetime spend. Source: S7:src/scheduler.mjs:975-975
- [accident] Timestamps for local clock times are written with a trailing `Z` (UTC marker), for sample data and for the import fallback. Sources: S5:src/catalog.mjs:631-631, S8:src/storage.mjs:286-286
- [accident] The daily KPI "next open slot" always searches for a 30-minute job starting at bay 1, whatever service the user cares about. Source: S7:src/scheduler.mjs:858-864
- [accident] Several exports are unused by the controller or any other file: `SERVICE_PACKAGES`, `APPOINTMENT_STATUSES`, `getPackageById`, `getStartTimeSlots`, `formatTimeMin`, `checkBookingConflict`, `transitionAppointment`, `createAppointment`, `updateAppointment`, and `ALLOWED_THEMES`. Sources: S5:src/catalog.mjs:100-100, S7:src/scheduler.mjs:655-683, S8:src/storage.mjs:24-24
- [accident] On load, stored data is checked for the appointment count and schema but not for the 64 KB byte cap, so the app can hold data it would refuse to import. Source: S8:src/storage.mjs:409-411
- [gap] Not supplied: the business goal and success measures (bookings per day, bay utilization target, no-show rate); what outcome should the shop owner see improve?
- [gap] Not supplied: who may use the tool and whether roles exist (front desk, technician, manager); no sign-in or permission check is present, so is open access on a shared device intended?
- [gap] Not supplied: data protection rules for customer names, phones, and plates held in browser storage and in backup files (retention, deletion, consent); what is required?
- [gap] Not supplied: closed days, holidays, per-bay or per-technician hours, and breaks; the code has one global window for every date and bay. What should apply?
- [gap] Not supplied: how services get added, repriced, or retired, and whether price changes should alter old appointments; the catalog is hard-coded, so is a settings surface wanted?
- [gap] Not supplied: whether multiple devices or users must share one schedule; storage is per browser, so is sync needed or explicitly out of scope?
- [gap] Not supplied: whether the product is a demo only or is meant for real shop use, and what the MIT-licensed `/demos/quickbay/` subpath implies for support.

## 6. Owner Triage Queue

<!-- Keep 1-to-1 atomic rows (never bundle multiple defects or gaps under one T<n>); clear every Pending decision before flipping Status to Triaged — Ready for AUTHOR. -->

| ID | Candidate Item | Tag | Owner Action | Decision |
|---|---|---|---|---|
| T1 | Subject is a single-shop 3-bay oil-change and express-maintenance admin tool | hypothesis | Confirm / Drop | Pending |
| T2 | Primary actor is shop staff; no customer-facing booking | hypothesis | Confirm / Drop | Pending |
| T3 | Core job is preventing bay double-booking and showing live bay occupancy | hypothesis | Confirm / Drop | Pending |
| T4 | Owner wants daily throughput and revenue KPIs on one screen | hypothesis | Confirm / Drop | Pending |
| T5 | Returning-customer history and return-visit booking are core intent | hypothesis | Confirm / Drop | Pending |
| T6 | Zero-server, browser-local storage with JSON backup is intended | hypothesis | Confirm / Drop | Pending |
| T7 | Product is a Riftspec showcase demo, not a production shop system | hypothesis | Confirm / Drop | Pending |
| T8 | Quality bar covers accessibility, XSS and prototype-pollution safety, responsive layout | hypothesis | Confirm / Drop | Pending |
| T9 | Scenario path from booking dialog to board advancement is the main flow | hypothesis | Confirm / Drop | Pending |
| T10 | No active overlap and one in-bay vehicle per bay and date must always hold | hypothesis | Confirm / Drop | Pending |
| T11 | 250-appointment cap versus 64 KB import cap | contradiction | Keep / Accident / Change | Pending |
| T12 | "Mon–Sat" label versus any-date booking | contradiction | Keep / Accident / Change | Pending |
| T13 | Invalid stored data is silently replaced with sample data | accident | Keep / Accident / Change | Pending |
| T14 | History matches by name alone | accident | Keep / Accident / Change | Pending |
| T15 | Local times stamped with trailing Z | accident | Keep / Accident / Change | Pending |
| T16 | KPI next open slot fixed to 30 min from bay 1 | accident | Keep / Accident / Change | Pending |
| T17 | Unused exports and alias functions | accident | Keep / Accident / Change | Pending |
| T18 | Load path does not enforce the 64 KB cap | accident | Keep / Accident / Change | Pending |
| T19 | Business goal and success measures | gap | Confirm / Drop | Pending |
| T20 | Users, roles, and access control | gap | Confirm / Drop | Pending |
| T21 | Customer data protection and retention | gap | Confirm / Drop | Pending |
| T22 | Closed days, holidays, per-bay hours | gap | Confirm / Drop | Pending |
| T23 | Catalog maintenance and price-change policy | gap | Confirm / Drop | Pending |
| T24 | Multi-device sharing or sync | gap | Confirm / Drop | Pending |
| T25 | Demo-only versus real shop use | gap | Confirm / Drop | Pending |
