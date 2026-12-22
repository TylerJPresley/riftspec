# QuickBay Auto Service

Status: Approved

## Layer 2: Structure

Scope: the whole QuickBay Auto Service workstation, divided into four parts with the seams between them and with the outside.

### 1. Parts

1. Catalog (part): owns the fixed QuickBay Auto Service shop configuration (three service bays with assigned technicians, five service packages with durations and prices, and operating-window rules) and the deterministic sample-day seed generator anchored to local today.
2. Scheduler (part): owns bay time-slot overlap detection, single-vehicle in-bay occupancy enforcement, next-open-slot suggestion, appointment lifecycle transition validation, live daily KPI calculation, multi-criteria queue filtering, and customer and vehicle history aggregation.
3. Storage (part): owns browser-local versioned persistence, prototype-pollution-safe backup export and import with size and schema validation, memory-only private-mode resilience, and confirmation-gated reset to a fresh sample shop day.
4. UI (part): renders the responsive Operate-mode Light-Only Cool Grey & Moss earthy workstation (zero dark mode toggle, zero Obsidian tokens) without markup injection, coordinates live bay actions, queue filtering, booking and edit dialogs, customer history drawers, and backup controls across the other parts, and provides the built-in static three-layer blueprint viewer.

### 2. Standing

1. Catalog: rsb-detail-catalog.md
2. Scheduler: rsb-detail-scheduler.md
3. Storage: rsb-detail-storage.md
4. UI: rsb-detail-ui.md

### 3. Seams between parts

1. UI to Catalog: requests for service bays, technicians, service packages, operating-window rules, and sample-day metadata cross from UI, and immutable shop definitions cross back. UI initiates on startup and whenever rendering bay, technician, package, or time-slot selectors.
2. UI to Scheduler: appointment lists, proposed booking or edit entries, stage-progression requests, active date and queue filter criteria, and customer or vehicle history lookups cross from UI, and conflict diagnostics, next-open-slot suggestions, validated transition results, filtered chronological queues, live KPI summaries, and customer visit histories cross back. UI initiates on startup and on every scheduling, stage-progression, filter, or history interaction.
3. Scheduler to Catalog: lookups for bay validity, service package duration and price, and shop operating-window bounds cross from Scheduler, and immutable shop definitions cross back so availability checks, slot suggestions, and revenue calculations always use authoritative constants. Scheduler initiates on every validation, slot search, or KPI computation.
4. UI to Storage: startup state loads (carrying the browser's local today date), appointment writes, backup export and import requests, and confirmed reset requests cross from UI, and validated state snapshots, storage health status, or structured export, import, and reset outcomes cross back. UI initiates on startup and on every state-mutating action.
5. Storage to Catalog: reference-validation queries and sample-day seed requests (carrying the local today date) cross from Storage, and valid bay identifiers, package identifiers, operating-window bounds, or a fresh conflict-free sample schedule cross back so Storage validates persisted or imported records and seeds cleanly. Storage initiates on initial load, backup import, and confirmed reset.
6. Storage to Scheduler: schedule invariant checks cross from Storage during backup import, and bay overlap and single-in-bay validation outcomes cross back so imported backups cannot introduce double-booked active slots or duplicate in-bay vehicles. Storage initiates when validating an imported backup payload.

### 4. Seams with the outside

1. The service advisor to UI: bay stage-progression clicks, new or edited appointment submissions, date switches, queue searches and filters, customer history lookups, return-visit triggers, backup downloads or uploads, and reset confirmations cross into UI, and the live bay board, KPI summary, schedule queue, conflict notices, history drawer, and exported backups cross back. The service advisor initiates through the operator's browser.
2. The showcase visitor to UI: workstation exploration and blueprint-viewer navigation cross into UI, and the live Operate-mode application, rendered three-layer blueprint documents, and links back to `riftspec.com` cross back. The showcase visitor initiates through the operator's browser.
3. UI to the operator's browser: local date and time reads, reduced-motion queries, accessible DOM updates, native dialog and drawer focus choreography, validated phone links, local file downloads and uploads, and relative fetches for local blueprint files cross between UI and the browser runtime. UI initiates on startup and on every user interaction.
4. Storage to the operator's browser: serialized state reads, writes, and removals cross between Storage and browser-local storage strictly under `quickbay-admin:v1` without reading or writing `riftspec-v3-theme`. Storage initiates on startup and after every appointment mutation, import, or confirmed reset.
5. The static web host to UI: static application pages, stylesheets, modules, and blueprint Markdown files cross from the static host to the operator's browser via relative paths so the workstation and blueprint viewer run identically at `/demos/quickbay/` and at any standalone static root. The operator's browser initiates on page load and when opening the blueprint viewer.
6. The site maintainer to Catalog: updates to service bays, technicians, service packages, pricing, operating hours, or sample-day seed templates cross into Catalog during showcase maintenance. The site maintainer initiates when updating the static shop configuration.

### 5. Shared things

1. Canonical shop configuration (three service bay definitions with assigned technicians, five service package definitions with fixed durations and prices, and the 08:00 to 17:30 operating window in 15-minute start increments), established by Catalog, relied on by Scheduler, Storage, and UI so durations, prices, bay labels, and time bounds stay identical everywhere.
2. Canonical appointment record shape and seven-status lifecycle (`scheduled`, `checked-in`, `in-bay`, `ready`, `completed`, `no-show`, `cancelled`), established by Scheduler (with bay and package identifiers from Catalog), relied on by Storage and UI for persistence, validation, and rendering.
3. Persisted workstation state snapshot shape (schema version and appointment collection), established by Storage, relied on by UI for rendering, state updates, and backup export or import.

### 6. Scenario paths

1. Realizes vision-3.1. Given the service advisor is running the active shop day across three service bays, when they inspect the live bay board and advance a vehicle through check-in, in-bay service, ready for pickup, and completion, then UI requests the transition from Scheduler, Scheduler verifies valid lifecycle order and enforces single-vehicle in-bay occupancy per bay, Storage persists the updated appointment, and UI refreshes the live bay board, queue, and KPI strip.
2. Realizes vision-3.2. Given the service advisor books a new appointment or edits an existing booking, when they select a date, service bay, start time, and service package, then UI queries Scheduler with Catalog package duration and operating-window rules to detect active bay overlaps and compute the next open slot, blocks saving while a conflict remains, and persists valid bookings through Storage.
3. Realizes vision-3.3. Given the service advisor needs to locate a customer booking or gauge daily shop load, when they switch dates, search by customer, phone, vehicle, or plate, or filter by bay, status, or service package, then UI queries Scheduler against the active appointment collection and Catalog prices, and renders the matching chronological queue alongside live daily KPI totals.
4. Realizes vision-3.4. Given a returning customer calls or arrives at the counter, when the service advisor opens that customer and vehicle history panel and starts a return visit, then UI queries Scheduler for the customer and vehicle visit history, displays chronological service records and spend in the drawer, and opens the booking dialog pre-filled with customer, vehicle, and recent package details.
5. Realizes vision-3.5. Given the service advisor wants to preserve shop schedule changes across reloads, transfer a schedule backup, or restore the sample shop day, when they make updates, export or import a backup file, or confirm a reset, then UI invokes Storage to persist changes locally, export or validate imported backups using Catalog and Scheduler invariants, or regenerate a current-day sample schedule from Catalog only after explicit confirmation.
6. Realizes vision-3.6. Given a service advisor or showcase visitor opens the workstation on mobile or desktop, when they navigate by pointer, touch, or keyboard or open the built-in blueprint viewer, then UI loads relative static assets from the static web host, applies the Light-Only Cool Grey & Moss earthy palette (no Obsidian, no dark mode toggle) verified across 53/53 light-mode WCAG 2.1 AA and 1.4.11 contrast pairs, renders accessible responsive Operate-mode views without markup injection, and serves the static three-layer blueprint viewer alongside links to `riftspec.com`.

### 7. Costs

None.

### 8. Risks

1. Given UI coordinates Catalog, Scheduler, and Storage directly, when conflict detection, lifecycle transitions, KPI math, or backup sanitization leak into UI code, then core operational invariants become coupled to DOM state and cannot be verified deterministically offline. Severity: Medium. Answered by structure-11.1, structure-11.2, and structure-11.3.
2. Given Storage imports external backup files containing appointments, when Storage checks field types without checking active time overlaps or duplicate in-bay vehicles, then an imported file could leave the bay board in an impossible state. Severity: High. Answered by structure-3.6 and structure-11.3.

### 9. Open Concerns

None.

### 10. Assumptions

1. All four parts execute synchronously inside the browser after static module loading, requiring zero network round-trips during scheduling, filtering, or persistence (with relative fetches used only when opening the static blueprint viewer). Basis: daily and historical shop appointment collections remain well within memory and local storage capacity. If wrong: UI and Storage would need asynchronous loading indicators and retry flows.
2. UI reads the browser's current local date and passes it explicitly into Storage and Catalog seed generation rather than letting Catalog read global clock state implicitly. Basis: keeps Catalog and Scheduler 100% deterministic across offline unit tests regardless of system date or time zone. If wrong: unit tests would require monkey-patching global date constructors.

### 11. Decisions

1. Separate Catalog, Scheduler, and Storage as pure, DOM-free parts apart from UI. Reason: satisfies deterministic offline testability (vision-6.7) and isolates shop rules, scheduling conflicts, and untrusted input sanitization from rendering.
2. Keep all conflict detection, next-open-slot search, status state-machine validation, KPI aggregation, queue filtering, and customer history logic inside Scheduler rather than splitting them across Catalog or UI. Reason: gives every appointment invariant and operational calculation one authoritative, unit-testable engine.
3. Give Storage a validation seam to both Catalog and Scheduler so backup imports are verified for schema safety, valid shop references, and zero bay conflicts before mutating persisted state. Reason: enforces defense in depth at the untrusted-import boundary.

## View: Lifecycle

Scope: how QuickBay Auto Service is published, maintained, backed up, and reset over time.

1. Given the workstation and blueprint viewer pass all blueprint, unit, contrast, and viewport checks, when the site maintainer publishes the static files to `/demos/quickbay/` on `riftspec.com` or any standalone static server, then every stylesheet, script, and blueprint document resolves via relative paths with zero backend services or external CDNs (vision-6.3, structure-4.5).
2. Given the shop owner updates bay assignments, technician names, service package durations, prices, or operating hours, when the site maintainer updates Catalog and verifies tests, then Scheduler, Storage validation, and UI selectors reflect the updated configuration automatically without duplicating constants (vision-6.2, structure-5.1, structure-4.6).
3. Given a service advisor switches workstations or wants to restore a clean demonstration day, when they export a backup, import a validated backup on another browser, or confirm a reset through UI and Storage, then schedule state transfers cleanly under strict validation or resets to a realistic conflict-free schedule anchored to the browser's current local date (vision-3.5, structure-6.5).
