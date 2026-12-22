# QuickBay Auto Service

Version: 0.1.0
Status: Approved
Blueprint status: Approved

## Layer 1: Vision

Scope: the whole QuickBay Auto Service appointment workstation, its shop operators, showcase visitors, site maintainer, browser runtime, and static host, and what lies beyond it.

### 1. Need

Front-counter service advisors at a busy three-bay quick-lube and oil change shop juggle phone bookings, walk-in check-ins, active vehicles in bays, and waiting customers using paper clipboards, whiteboards, or disconnected spreadsheets. Without a single live schedule board, advisors accidentally double-book the same service bay, lose track of which vehicle currently occupies a bay, waste time re-typing returning customers' vehicle details, and cannot see at a glance how many cars are waiting, in service, or ready for pickup. They want one fast, dependable appointment workstation that opens directly onto the live three-bay floor and daily schedule queue, blocks overlapping bay bookings before they happen, advances each vehicle through its service stages in one click, surfaces customer and vehicle history on demand, and keeps schedule changes locally in the browser with safe backup and recovery.

### 2. Actors and outsiders

1. **The service advisor (actor):** the front-counter operator at QuickBay Auto Service who books and edits oil change appointments, checks in arriving drivers, advances vehicles across three service bays, reviews customer and vehicle service history, and monitors daily shop volume and revenue.
2. **The showcase visitor (actor):** a developer or technical evaluator arriving from `riftspec.com` to inspect an Operate-mode administrative web application built from a verified Riftspec Blueprint stack and read its governing blueprint documents directly in the browser.
3. **The site maintainer (actor):** the owner who maintains the MIT-licensed QuickBay Auto Service showcase, keeps its shop configuration and blueprint stack current, and hosts it under `/demos/quickbay/` on `riftspec.com` as well as on standalone static servers.
4. **The operator's browser (outsider):** the desktop, tablet, or mobile web browser that renders the workstation, supplies the local date and time for today's shop day, reports reduced-motion preferences, opens clickable phone links, persists browser-local schedule state, and handles local backup file downloads and uploads.
5. **The static web host (outsider):** `riftspec.com` (serving the workstation under `/demos/quickbay/`) or any standalone static HTTP server delivering self-contained application files and blueprint documents with zero backend services or content delivery networks.

### 3. Value

1. Given the service advisor is running the active shop day across three service bays, when they inspect the live bay board and advance a vehicle through check-in, in-bay service, ready for pickup, and completion, then the bay assignment and appointment stage update immediately while blocking two vehicles from occupying the same bay simultaneously.
2. Given the service advisor books a new appointment or edits an existing booking, when they select a date, service bay, start time, and service package, then the workstation checks bay availability in real time, prevents overlapping active bookings in the same bay, and offers the next open slot when a conflict exists.
3. Given the service advisor needs to locate a customer booking or gauge daily shop load, when they switch dates, search by customer, phone, vehicle, or plate, or filter by bay, status, or service package, then they see matching appointments in chronological order alongside live daily counts and projected revenue.
4. Given a returning customer calls or arrives at the counter, when the service advisor opens that customer and vehicle history panel and starts a return visit, then they see prior visits, services, and spend in chronological order and open a new booking pre-filled with the customer, vehicle, and recent package.
5. Given the service advisor wants to preserve shop schedule changes across reloads, transfer a schedule backup, or restore the sample shop day, when they make updates, export or import a backup file, or confirm a reset, then changes persist locally in the browser, imported files validate safely without altering existing data on error, and reset restores a realistic current-day schedule only after explicit confirmation.
6. Given a service advisor or showcase visitor opens the workstation on mobile or desktop, when they navigate by pointer, touch, or keyboard or open the built-in blueprint viewer, then the interface opens directly on the live workspace in a Light-Only Cool Grey & Moss earthy theme with high-contrast accessible controls, zero dark mode toggle, zero horizontal overflow, and readable links to the governing blueprints and host site.

### 4. Focus

QuickBay Auto Service covers a self-contained, zero-backend Operate-mode appointment administration workstation for a three-bay quick-lube shop operating from 08:00 to 17:30 local time in 15-minute start increments across five fixed-duration, fixed-price oil change service packages; a live three-bay floor board with one-click status progression across scheduled, checked-in, in-bay, ready, completed, no-show, and cancelled states; deterministic bay time-slot conflict detection with next-open-slot suggestions; live daily operational metrics; a searchable, multi-criteria chronological appointment queue; a customer and vehicle history drawer with one-click return-visit pre-fill; browser-local persistence with validated backup export and import and confirmed sample-day reset; a Light-Only Cool Grey & Moss earthy palette (letting the implementer choose exact complementary earthy tints and visual styling while avoiding Obsidian and dark mode toggles); and a built-in static three-layer blueprint viewer. It does not cover dark mode or theme toggling, online customer self-booking portals, payment processing or invoicing, SMS or email notifications, inventory or parts purchasing, multi-shop tenant management, user authentication or staff payroll, server-side APIs or cloud databases, or real-time multi-device synchronization.

### 5. Success measures

1. Attempting to book, edit, or move a vehicle into a conflicting active time slot or into an already occupied in-bay slot is blocked 100% of the time, and a valid next open slot is suggested whenever capacity remains on the selected day (vision-3.1, vision-3.2).
2. Advancing an appointment along the valid lifecycle updates the live bay board, queue view, and daily KPI counts immediately with zero invalid status transitions permitted (vision-3.1, vision-3.3).
3. Filtering the daily queue by date, text query, bay, status, or package returns exact deterministic chronological matches, and opening customer and vehicle history aggregates every recorded visit and pre-fills a return booking without requiring re-entry of customer or vehicle fields (vision-3.3, vision-3.4).
4. Schedule edits, exported backups, and validated imports survive full browser reloads, malformed or oversized import files leave existing data intact with clear error feedback, and resetting restores a conflict-free sample day anchored to local today only after explicit confirmation (vision-3.5).
5. The application and its built-in blueprint viewer run with zero backend calls and zero external CDN assets at both `/demos/quickbay/` and any standalone static root, pass all 53 light-mode WCAG 2.1 AA and 1.4.11 contrast pairs in the Light-Only Cool Grey & Moss earthy theme (with zero dark mode toggle and zero Obsidian tokens), and maintain zero horizontal overflow from 320px to 1440px viewports (vision-3.6).

### 6. Qualities and constraints

1. **Scheduling integrity:** active appointments (`scheduled`, `checked-in`, `in-bay`, `ready`) on the same date and bay must never overlap in time, and at most one vehicle may hold `in-bay` status in any single bay at the same time.
2. **Shop configuration fidelity:** the workstation must enforce the pinned QuickBay Auto Service operating hours (08:00 to 17:30 local time, 15-minute start increments), three named bays with assigned technicians, and five fixed-duration, fixed-price service packages, set by the shop owner specification.
3. **Static portability:** the entire application and blueprint viewer must run as self-contained client-side static files using relative paths with zero backend services and zero external CDN dependencies, operating identically at `/demos/quickbay/` on `riftspec.com` and at `/` on any standalone static server, set by the site maintainer's hosting requirement.
4. **Local-only resilience:** all appointment records stay strictly inside the operator's browser with zero server transmission, clean recovery from corrupted or unavailable browser storage, and safe confirmation-gated reset back to a realistic current-day sample schedule.
5. **Injection and import safety:** untrusted text from customer names, vehicle notes, or imported backup files must never be interpreted as markup or executable script, oversized or malformed imports must be rejected safely before mutation, and outbound phone links must be validated before rendering.
6. **Operate-mode Light-Only Cool Grey & Moss accessibility:** the workstation opens directly on the live operational workspace using a Light-Only Cool Grey & Moss earthy palette (clean cool light-grey canvas such as `#f2f4f5`, crisp white card surfaces `#ffffff`, earthy moss/pine green and slate-teal complementary tones such as `#33634a` and `#2c5b66`, warm ochre/stone accents, and dark charcoal ink `#1c2226`); implementations must not use Obsidian, must not add a dark mode toggle, and must not read or write `riftspec-v3-theme`; the implementer chooses exact complementary earthy tints and visual presentation while passing all 53/53 light-mode WCAG 2.1 AA and 1.4.11 contrast pairs via `riftspec-interfaces-verify.mjs --theme-css theme.css --mode light`, providing input-appropriate desktop control density and mobile touch targets, supporting complete keyboard and screen-reader operability, honoring reduced-motion preferences, and avoiding horizontal overflow from 320px to 1440px.
7. **Deterministic testability:** shop configuration, sample-day seeding, conflict detection, slot suggestion, status transitions, KPI calculations, queue filtering, history aggregation, and persistence validation are deterministic and testable offline without a live browser or network.

### 7. Vocabulary

1. **Service bay:** one of three dedicated physical work bays at QuickBay Auto Service—Bay 1 (Express Oil, Tech Marcus Reid), Bay 2 (Full Synthetic & Filter, Tech Elena Vance), and Bay 3 (Multi-Point & Fluids, Tech Devon Brooks).
2. **Service package:** one of five fixed-duration, fixed-price oil change offerings—Conventional Oil Change (25 min, $49), Full Synthetic Oil Change (30 min, $89), High-Mileage Oil Change (30 min, $74), Diesel Oil & Filter (45 min, $129), and Oil + Tire Rotation Bundle (45 min, $119).
3. **Appointment:** a scheduled or historical service visit pairing a customer, vehicle, service bay, service package, local date, start time, duration, price, status, and optional advisor notes.
4. **Active status:** one of the four workflow stages (`scheduled`, `checked-in`, `in-bay`, `ready`) during which an appointment reserves its bay time slot and participates in double-booking conflict checks.
5. **Terminal status:** one of the three closed outcomes (`completed`, `no-show`, `cancelled`) that releases the bay time slot and preserves the visit record for reporting and customer history.
6. **Live bay board:** the operational workstation panel displaying all three service bays side by side with assigned technician, current or next vehicle, stage badge, and one-click progression controls.
7. **Schedule queue:** the chronological list of appointments for a selected date, filterable by search text, bay, status, and service package.
8. **Operating window:** the shop's daily booking hours from 08:00 to 17:30 local time, accepting bookings on 15-minute start-time increments whose end time fits at or before 17:30.
9. **Sample shop day:** a realistic, conflict-free set of appointments dynamically anchored to the operator's current local date (plus recent prior visits for repeat customers) seeded on initial launch or confirmed reset.
10. **Blueprint viewer:** a built-in static page bundled alongside the workstation that renders the project's three-layer Riftspec Blueprint documents directly in the browser.

### 8. Costs

1. Given QuickBay Auto Service runs as self-contained static files hosted on `riftspec.com` with zero backend services, databases, or external CDN dependencies, when service advisors or showcase visitors use the workstation at any volume, then it costs 0 USD per month in incremental runtime spend. Paid by the site maintainer.

### 9. Risks

1. Given an advisor books or moves appointments rapidly during peak hours, when a booking overlaps an existing active slot or a second vehicle enters an occupied bay, then bay congestion and customer wait-time failures occur. Severity: High. Answered by vision-6.1 and vision-12.2.
2. Given an advisor pastes special characters into customer notes or imports a malformed, oversized, or crafted backup file, when the workstation parses or displays the content, then unsafe parsing or markup injection could corrupt existing schedules, pollute runtime objects, or execute unintended script. Severity: High. Answered by vision-6.4 and vision-6.5.
3. Given the workstation is hosted both under `/demos/quickbay/` on `riftspec.com` and at `/` on standalone static servers, when stylesheets, scripts, or blueprint files use root-anchored paths or remote CDNs, then standalone deployments fail to load styles, logic, or blueprints. Severity: Medium. Answered by vision-6.3.
4. Given a showcase visitor opens the demo on any future calendar date, when sample appointments use fixed historical dates, then today's live board appears empty and fails to demonstrate active shop operations. Severity: Medium. Answered by vision-12.3.

### 10. Open Concerns

None.

### 11. Assumptions

1. A single three-bay oil change location handles at most a few dozen appointments per day and hundreds of stored historical visits within a browser session, fitting comfortably inside browser-local persistence limits without pagination or a backend database. Basis: three bays operating 9.5 hours per day with 25 to 45 minute services yield roughly 35 to 60 daily appointments at maximum capacity. If wrong: historical archiving or multi-page storage would be required.
2. Service advisors and showcase visitors use modern desktop, tablet, or mobile browsers with accurate local clocks and standard local storage and file APIs, or accept an in-memory session when strict private mode blocks local storage. Basis: standard consumer and workstation browser capabilities for zero-backend web applications. If wrong: an explicit manual date selector and persistent session warning banner would carry primary reliance.

### 12. Decisions

1. Build QuickBay Auto Service as an MIT-licensed, zero-backend, zero-CDN static web application using relative paths and browser-local persistence rather than a server-backed booking system. Reason: keeps incremental hosting cost at zero, keeps all schedule data local to the operator's browser, guarantees `/demos/quickbay/` and standalone root portability, and provides a clean Operate-mode showcase for `riftspec.com`.
2. Enforce strict non-overlapping active time slots per bay plus a separate single-vehicle-in-bay occupancy guard during `in-bay` transitions rather than allowing soft overbooking warnings only. Reason: prevents physical bay collisions and early-arrival double occupancy on the shop floor.
3. Seed initial and confirmed-reset workspaces dynamically relative to the operator's local today date (including realistic multi-visit customer histories) rather than shipping static hardcoded dates. Reason: ensures the live three-bay board, KPI strip, queue, and customer history drawer always feel immediately active on any date a visitor opens the demo.
4. Use a single Light-Only Cool Grey & Moss earthy palette (clean cool light-grey canvas, crisp white cards, moss/pine green, slate-teal, and warm ochre/stone accents, dark charcoal ink; 53/53 light-mode WCAG 2.1 AA and 1.4.11 verified contrast pairs via `riftspec-interfaces-verify.mjs --theme-css theme.css --mode light`), omit any dark mode toggle, Obsidian tokens, or `riftspec-v3-theme` coupling, and omit any marketing hero banner. Reason: suits bright-bay shop counter readability, gives implementers room to craft exact complementary earthy styling within verified light-mode contrast bounds, and honors Operate-mode restraint.
