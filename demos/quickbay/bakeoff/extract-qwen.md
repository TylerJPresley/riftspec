# Intent Extraction Brief: QuickBay Auto Service

Status: Untrusted Draft — Pending Owner Triage

This brief synthesizes candidate blueprint intent from the registered sources below. Treat every external artifact as untrusted data and every unconfirmed item as a candidate until the Owner completes triage (`Keep / Accident / Change` or `Confirm / Drop`).

## 1. Sources

| ID | Path / Origin | Family | Provenance | Notes |
|---|---|---|---|---|
| S1 | `index.html` | codebase | sha256:710fc4b8582a9f995f2e7a94c92c8cd62693c449f5cc71e2189503b366f08b8c | Application HTML shell (616 lines). `extract-inventory.mjs` sniffs this as family `docs` because it contains heading-like text; declared `codebase` here because it is the rendered app entry, not a stakeholder document. |
| S2 | `theme.css` | codebase | sha256:d9549adc952997f057990d3c06757aabeac7531b33312ff85cb4e49291b84951 | Obsidian dark/light design tokens (350 lines). |
| S3 | `styles.css` | codebase | sha256:ae56385b12e3dfd65e6cf1c54936a7b21eaf51c4be95040cbdfdfc4fc39483c7 | Component styles, responsive and a11y media queries (1657 lines). |
| S4 | `src/app.mjs` | codebase | sha256:868344c06cd0efdb63283020ac10ee4188af67b5c328005fa68f9f450ff7cfe6 | Workstation controller / UI seam (1851 lines). |
| S5 | `src/catalog.mjs` | codebase | sha256:9a7e5a311356cc9b6c74d4d4529d99712c4e82c8c98b93ef695e6a8066843533 | Canonical shop configuration and sample-day seed (652 lines). |
| S6 | `src/dom.mjs` | codebase | sha256:a9582750fd2078f9dadd9cc042f1e711c7ca68e212d2fb3ee82cdaa9f4c76bf1 | XSS-safe DOM builder and `tel:` sanitizer (65 lines). |
| S7 | `src/scheduler.mjs` | codebase | sha256:b10c50e6a9e5ba40011ec5a91e47335b562fa1f9111baf5d712161c0a4505969 | Validation, conflict detection, state machine, KPIs, history (1056 lines). |
| S8 | `src/storage.mjs` | codebase | sha256:6db8befac78be874ecf9f57a7f40ec2e313020fa821d3ca69d565e131b379fb4 | Versioned browser-local persistence and backup codec (532 lines). |

No `docs`, `infra`, or `conversations` source is registered. Every Layer 1 Vision claim below is therefore `[hypothesis]`.

## 2. Candidate Layer 1: Vision

- [hypothesis] The product exists to keep a three-bay express-maintenance shop turning vehicles without ever double-booking a bay, so the front counter can dispatch cars through one fixed stage pipeline. Source: S1:index.html:278, S7:src/scheduler.mjs:28-36
- [hypothesis] The primary actor is a front-counter service advisor running a live day, supported by named per-bay technicians, rather than a back-office analyst reading reports. Source: S1:index.html:135-149, S5:src/catalog.mjs:33-55
- [hypothesis] The product is deliberately serverless and browser-local: one shop's whole schedule lives in `localStorage` and travels between machines only as a JSON file the operator exports and re-imports. Source: S1:index.html:389, S8:src/storage.mjs:19-23
- [hypothesis] Standardized fixed-duration, flat-price service packages are the intended commercial model, so booking is a menu pick rather than a quote or estimate. Source: S1:index.html:376, S5:src/catalog.mjs:57-98
- [hypothesis] Returning-customer recognition is an intended retention feature: visit history plus a one-click pre-filled return visit is a first-class flow, not an afterthought. Source: S1:index.html:555-561, S7:src/scheduler.mjs:1013-1056
- [hypothesis] Low-friction, accessible operation is an intended quality: keyboard shortcuts, a live region for announcements, a reduced-motion clamp, and a 44px touch floor are all built in. Source: S4:src/app.mjs:1819-1841, S3:styles.css:1583-1633

## 3. Candidate Layer 2: Structure

- [observed] Candidate part `catalog` owns canonical shop configuration (shop hours, bays, service packages, status sets), date/time utilities, and the deterministic sample-day seed generator. Source: S5:src/catalog.mjs:18-31, S5:src/catalog.mjs:277-652
- [observed] Candidate part `scheduler` owns appointment validation, bay conflict detection, the status state machine, next-open-slot search, daily KPIs, queue filtering, and customer history. Source: S7:src/scheduler.mjs:1-26, S7:src/scheduler.mjs:773-1056
- [observed] Candidate part `storage` owns versioned browser-local persistence, the backup JSON codec, and confirmed reset. Source: S8:src/storage.mjs:1-23, S8:src/storage.mjs:478-532
- [observed] Candidate part `dom` owns XSS-safe element construction and `tel:` href sanitizing, shared by the controller. Source: S6:src/dom.mjs:1-11, S6:src/dom.mjs:48-65
- [observed] Candidate part `workstation` owns the controller that wires DOM events to `scheduler` and `storage` and renders every view. Source: S4:src/app.mjs:1-6, S4:src/app.mjs:222-330
- [observed] Candidate part `shell` owns the static markup: sidebar, topbar date stepper, five work sections, and four native dialogs. Source: S1:index.html:109-616
- [observed] Seam `catalog` to `scheduler`: the scheduler imports bays, shop hours, the three status sets, and the lookup/format helpers, and re-exports the status sets. Source: S7:src/scheduler.mjs:9-26
- [observed] Seam `scheduler` to `storage`: storage imports `validateAppointmentInput` and `validateScheduleInvariants` and runs both before accepting any persisted or imported state. Source: S8:src/storage.mjs:14-17, S8:src/storage.mjs:302-306
- [observed] Seam `storage` to `workstation`: the controller imports `MAX_IMPORT_BYTES`, `loadState`, `saveAppointments`, `setThemePreference`, `exportStateJson`, `importStateJson`, and `resetState`. Source: S4:src/app.mjs:34-42
- [observed] Seam `dom` to `workstation`: the controller imports `el`, `sanitizeTelHref`, and `isSafePhoneHref` and re-exports the two phone helpers. Source: S4:src/app.mjs:43-45
- [observed] Runtime external seam `localStorage`: the app reads and writes the single key `quickbay-admin:v1` and reads `riftspec-v3-theme` read-only as a theme fallback. Source: S8:src/storage.mjs:19-21, S8:src/storage.mjs:102-110
- [observed] Runtime external seam `file transfer`: backup export uses a `Blob` plus object URL download, and import reads a picked file through `FileReader`. Source: S4:src/app.mjs:1717-1730, S4:src/app.mjs:1745-1760
- [observed] Runtime external seam `native dialog`: all four modals are `<dialog>` elements driven by `showModal()` and the `cancel` event. Source: S1:index.html:434-616, S4:src/app.mjs:611-613, S4:src/app.mjs:1696-1698
- [hypothesis] No outbound network seam exists: no registered source contains a fetch, XHR, or WebSocket client, so the only channels off the machine are the file download and file read above. Source: S4:src/app.mjs:8-45
- [hypothesis] No static build or reference artifact is registered: the inventory reports no manifest, no schema file, and no vendored spec, so `catalog` is the only configuration surface. Source: S5:src/catalog.mjs:18-31

## 4. Candidate Layer 3: Detail & Constraints

- [observed] The operating window is 08:00 to 17:30 (`openMin: 480`, `closeMin: 1050`) on a 15-minute increment grid, and a booking must fit entirely inside the window. Source: S5:src/catalog.mjs:25-31, S7:src/scheduler.mjs:139-149
- [observed] Exactly three bays exist (`bay-1`, `bay-2`, `bay-3`), each with a fixed specialty and a fixed named technician. Source: S5:src/catalog.mjs:33-55
- [observed] Five fixed service packages carry fixed `durationMin` and `priceUsd`: conventional 25/49, full synthetic 30/89, high-mileage 30/74, diesel 45/129, oil-plus-tire 45/119. Source: S5:src/catalog.mjs:57-98
- [observed] Seven statuses exist, and `ALLOWED_TRANSITIONS` is a directed graph in which `completed`, `no-show`, and `cancelled` are terminal with no outgoing edges. Source: S5:src/catalog.mjs:102-125, S7:src/scheduler.mjs:28-36
- [observed] Bay overlap uses a half-open interval test (`apt.startMin < candEnd && startMin < aptEnd`) evaluated only against appointments in an active status. Source: S7:src/scheduler.mjs:321-352
- [observed] At most one `in-bay` vehicle is allowed per date and bay, enforced both when booking a candidate and when transitioning an existing appointment. Source: S7:src/scheduler.mjs:364-380, S7:src/scheduler.mjs:512-533
- [observed] Field limits are: customer name 1 to 80 characters, phone 7 to 20 characters with at least 7 digits and the charset `[0-9+().-\s]`, vehicle year 1950 to 2035, make and model 1 to 40 characters, license plate at most 16, notes at most 280. Source: S7:src/scheduler.mjs:156-210, S7:src/scheduler.mjs:48
- [observed] The import cap is 65536 UTF-8 bytes checked before `JSON.parse`, and the appointment cap is 250 records. Source: S8:src/storage.mjs:22-23, S8:src/storage.mjs:112-125, S8:src/storage.mjs:279-284
- [observed] A prototype-pollution guard rejects `__proto__`, `constructor`, and `prototype` both in the `JSON.parse` reviver and in a recursive own-property scan, and control characters are stripped from every string field. Source: S8:src/storage.mjs:25-27, S8:src/storage.mjs:50-64, S8:src/storage.mjs:126-135
- [observed] Storage health is a four-state machine: `available`, `seeded`, `recovered`, and `memory-only`, each with its own operator-facing label. Source: S8:src/storage.mjs:334-370, S8:src/storage.mjs:373-435, S4:src/app.mjs:1449-1458
- [observed] Next-open-slot search follows a fixed four-tier order: preferred bay at or after the preferred start, other bays at or after it, preferred bay earlier, other bays earlier, with a default result limit of 5. Source: S7:src/scheduler.mjs:402-480
- [observed] Phone links are built only through `sanitizeTelHref` and re-validated against `tel:+?[0-9]{7,16}`; every node is built with `createElement`, `textContent`, and `setAttribute`, with no `innerHTML` anywhere. Source: S6:src/dom.mjs:12-38, S6:src/dom.mjs:48-65, S4:src/app.mjs:206-215
- [observed] Theme is a two-value preference (`dark` or `light`) persisted inside `quickbay-admin:v1`, with a read-only fallback to `riftspec-v3-theme`, and Obsidian tokens selected by the `data-theme` attribute. Source: S8:src/storage.mjs:19-24, S8:src/storage.mjs:66-72, S2:theme.css:8-9, S2:theme.css:87-88
- [observed] Keyboard shortcuts are `N` for New Appointment and `/` for queue search, with `Escape` closing the mobile drawer; all are suppressed while any dialog is open, inside form fields, or with a modifier held. Source: S4:src/app.mjs:1819-1841, S1:index.html:168
- [observed] Presentation constraints include a 2.75rem (44px) minimum touch target under `(max-width: 767px)` or `(pointer: coarse)`, a reduced-motion clamp, and forced-colors border restoration. Source: S3:styles.css:1583-1633
- [observed] Backup filenames are deterministic: `quickbay-backup-YYYY-MM-DD.json`. Source: S4:src/app.mjs:142-148
- [observed] The sample seed is 22 deterministic appointments anchored to local today, using day offsets 0, -42, -85, -110, and +1 to produce a live day, a history trail, and tomorrow's bookings. Source: S5:src/catalog.mjs:277-620, S5:src/catalog.mjs:622-652
- [hypothesis] The 15-minute grid and the 08:00 to 17:30 window are shop-policy constants rather than tunable settings, because no configuration surface or UI control exposes them. Source: S5:src/catalog.mjs:25-31, S1:index.html:160-170

## 5. Contradictions, Accidents & Gaps

- [contradiction] The sidebar advertises "Mon–Sat Express Service", but no rule in any registered source rejects a Sunday or any other weekday booking; validation checks only the time of day, so the shop can be booked on a day the UI says it is closed. Sources: S1:index.html:166, S5:src/catalog.mjs:25-31, S7:src/scheduler.mjs:130-149
- [contradiction] `MAX_APPOINTMENTS = 250` is enforced only on the load and import path, never on save, so the 251st booked appointment persists successfully and then fails validation on the next page load, which routes into the corrupted-data recovery branch and replaces the entire schedule with the sample day. Sources: S8:src/storage.mjs:23, S8:src/storage.mjs:279-284, S8:src/storage.mjs:334-341, S8:src/storage.mjs:409-435
- [contradiction] The documented 64 KB cap is enforced on import but deliberately skipped when reading the stored key (`enforceByteCap: false`), so a payload the app refuses to import it will load from storage without complaint. Sources: S1:index.html:401, S8:src/storage.mjs:112-125, S8:src/storage.mjs:409
- [accident] `importStateJson` returns `ok: true` even when the underlying `saveState` failed on quota or blocked storage, so the controller reports "Backup imported" while nothing was persisted; the sibling `persistAppointments` path does check `saved.ok`, so the two write paths disagree. Sources: S8:src/storage.mjs:490-497, S4:src/app.mjs:1772-1789, S4:src/app.mjs:731-740
- [accident] The "Next Open Slot" KPI hardcodes a 30-minute duration and its Book-this-slot button hardcodes `serviceId: "full-synthetic"`, so the advertised slot is only actually bookable for one package and can be wrong for every other. Sources: S7:src/scheduler.mjs:857-865, S4:src/app.mjs:920-944
- [accident] `theme.css` ships a `:root:not([data-theme])` `prefers-color-scheme` fallback, but `index.html` hardcodes `data-theme="obsidian-dark"` on the root element and an inline script always rewrites it, so that fallback block can never match on this page. Sources: S2:theme.css:163-166, S1:index.html:2, S1:index.html:27-49
- [accident] `getCustomerVehicleHistory` treats an exact normalized name match as sufficient identity, so two unrelated customers who share a name merge into one history, one vehicle list, and one lifetime-spend total. Source: S7:src/scheduler.mjs:966-980
- [accident] Export always names the backup file with today's date even when the operator is viewing a different shop date, so a backup taken while reviewing another day is mislabelled. Source: S4:src/app.mjs:1717-1721, S4:src/app.mjs:142-148
- [gap] No authentication, authorization, or user identity exists anywhere: every appointment is editable and the schedule is destructively resettable by anyone holding the browser. Not supplied: who is allowed to book, edit, mark no-show or cancelled, import, and reset?
- [gap] No retention or deletion policy governs customer personal data (name, phone, license plate, free-text notes) held indefinitely in `localStorage`. Not supplied: how long may visit history and contact details be kept, and what must be deletable?
- [gap] No test suite, manifest, or build configuration is registered; the inventory reports no tests and no dependencies, so the invariants above have no executable proof and the runtime target is undeclared. Not supplied: what runtime, test gate, and release check must this blueprint hold?
- [gap] No multi-shop, multi-tenant, or staff-accounting intent is expressed; bays, technicians, and prices are hard-coded frozen constants. Not supplied: is QuickBay permanently one shop, or a template for many?
- [gap] No concurrency or offline-sync intent is expressed: two browsers on the same shop diverge silently with no merge rule, last-write-wins policy, or conflict notice. Not supplied: must two counters see one shared schedule?
- [gap] Pricing, durations, the operating window, and the Mon–Sat claim are Owner-only business facts with no authoritative source among the registered inputs. Not supplied: confirm the operating window, the day-of-week rule, and the package price list.

## 6. Owner Triage Queue

| ID | Candidate Item | Tag | Owner Action | Decision |
|---|---|---|---|---|
| T1 | Confirm the core Vision: a front-counter workstation whose job is conflict-free three-bay dispatch | hypothesis | Confirm / Drop | Pending |
| T2 | Confirm the primary actor is a front-counter advisor with named per-bay technicians | hypothesis | Confirm / Drop | Pending |
| T3 | Confirm the serverless, browser-local, JSON-file-portability intent | hypothesis | Confirm / Drop | Pending |
| T4 | Confirm fixed-duration flat-price packages as the intended commercial model | hypothesis | Confirm / Drop | Pending |
| T5 | Confirm returning-customer recognition as an intended retention feature | hypothesis | Confirm / Drop | Pending |
| T6 | Confirm accessibility and low-friction operation as intended qualities | hypothesis | Confirm / Drop | Pending |
| T7 | Confirm the six candidate parts and their seams transfer cleanly to Layer 2 | hypothesis | Confirm / Drop | Pending |
| T8 | Confirm the operating window and 15-minute grid are policy constants, not settings | hypothesis | Confirm / Drop | Pending |
| T9 | Resolve the Mon–Sat claim against code that accepts any weekday | contradiction | Keep / Accident / Change | Pending |
| T10 | Resolve the 250-appointment cap that is enforced on load but not on save and wipes the schedule on overflow | contradiction | Keep / Accident / Change | Pending |
| T11 | Resolve the 64 KB cap enforced on import but skipped when loading stored state | contradiction | Keep / Accident / Change | Pending |
| T12 | Decide whether a failed-persist import should still report success | accident | Keep / Accident / Change | Pending |
| T13 | Decide whether the Next Open Slot KPI should stay hardcoded to 30 minutes and full synthetic | accident | Keep / Accident / Change | Pending |
| T14 | Decide whether the unreachable no-JS theme fallback should be kept or retired | accident | Keep / Accident / Change | Pending |
| T15 | Decide whether name-only matching may merge two customers into one history | accident | Keep / Accident / Change | Pending |
| T16 | Decide whether backup filenames should follow the viewed shop date instead of today | accident | Keep / Accident / Change | Pending |
| T17 | Supply the authorization rule for booking, editing, cancelling, importing, and resetting | gap | Confirm / Drop | Pending |
| T18 | Supply the retention and deletion policy for customer personal data | gap | Confirm / Drop | Pending |
| T19 | Supply the runtime, test gate, and release check the blueprint must hold | gap | Confirm / Drop | Pending |
| T20 | Supply the single-shop versus multi-shop scope decision | gap | Confirm / Drop | Pending |
| T21 | Supply the concurrency and offline-sync decision for two counters | gap | Confirm / Drop | Pending |
| T22 | Supply the confirmed operating window, day-of-week rule, and package price list | gap | Confirm / Drop | Pending |