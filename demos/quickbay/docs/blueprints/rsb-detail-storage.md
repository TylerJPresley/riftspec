# QuickBay Auto Service

Status: Approved

## Layer 3: Detail

Scope: Storage part only, covering browser-local persistence under `quickbay-admin:v1`, prototype-pollution-safe JSON backup export and import with a 64 KB cap, read-only `riftspec-v3-theme` fallback, memory-only private-mode resilience, and confirmed reset to a fresh current-day sample schedule.

### Storage (part)

#### 1. Responsibility

Owns client-side persistence of QuickBay Auto Service workstation state (schema version, theme preference, and appointment records) under `localStorage["quickbay-admin:v1"]`, read-only initial theme fallback to `riftspec-v3-theme`, defensive recovery from corrupted or unavailable browser storage (memory-only fallback on `SecurityError` or `QuotaExceededError`), prototype-pollution-safe JSON backup export and import capped at 64 KB, and confirmation-gated reset back to a freshly generated sample shop day.

#### 2. Concepts and states

1. **Storage key and version:** `STORAGE_KEY = "quickbay-admin:v1"`, `HOST_THEME_KEY = "riftspec-v3-theme"` (read-only fallback), and `SCHEMA_VERSION = 1`.
2. **Persisted state object:** `{ version: 1, theme: "dark" | "light", appointments: Appointment[] }`.
3. **Storage health state:** `"available"` (reads and writes succeed in `localStorage`), `"seeded"` (first launch with no prior stored record; seeded cleanly from Catalog for local today), `"recovered"` (corrupted or incompatible stored JSON was replaced cleanly with a fresh sample shop day without crashing), or `"memory-only"` (`localStorage` threw `SecurityError` or `QuotaExceededError` and the workstation continues operating in memory).
4. **Import outcome:** `{ ok: true, state, warnings: string[] }` when the payload passes size, schema, reference, and schedule-invariant validation, or `{ ok: false, error: string }` on rejection with existing persisted state completely untouched.
5. **Reset outcome:** `{ reset: true, state, health }` when `{ confirmed: true }` is explicitly supplied, or `{ reset: false, state }` when confirmation is missing or false.

#### 3. Seams

1. UI to Storage, offers: functions `createInitialState(todayDate, opts)`, `loadState(todayDate, opts)`, `saveState(state, opts)`, `setThemePreference(state, theme, opts)`, `saveAppointments(state, appointments, opts)`, `exportStateJson(state)`, `importStateJson(rawJson, opts)`, and `resetState(todayDate, opts)`; needs: current local `todayDate` (`YYYY-MM-DD`), state mutations, raw JSON text on import, and `{ confirmed: true }` before resetting.
2. Storage to Catalog, needs: `getValidBayIds()`, `getValidServiceIds()`, `getServiceById(id)`, `getShopHours()`, and `createSampleAppointments(todayDate)` from structure-5.1 to validate appointment references and build conflict-free initial or reset sample schedules.
3. Storage to Scheduler, needs: `ALL_STATUSES`, `validateAppointmentInput`, and `validateScheduleInvariants` from structure-5.2 to confirm imported backups satisfy every field bound, bay overlap rule, and single-in-bay invariant before committing.
4. Storage to the operator's browser, offers and needs: calls to the Web Storage API (`window.localStorage.getItem`, `setItem`, `removeItem`) per the WHATWG HTML Living Standard (Web Storage, accessed 2026-12-18), catching `SecurityError` and `QuotaExceededError` cleanly.

#### 4. Rules

1. Realizes vision-3.5. Given the service advisor wants to preserve shop schedule changes across reloads, transfer a schedule backup, or restore the sample shop day, when they make updates, export or import a backup file, or confirm a reset, then Storage persists updates immediately under `quickbay-admin:v1`, outputs pretty-printed v1 JSON on export, validates imported JSON against strict byte-size, schema, prototype-safety, Catalog-reference, and Scheduler-invariant checks before applying it, and restores a fresh Catalog sample schedule anchored to `todayDate` only when `confirmed === true` is passed to `resetState`.
2. Realizes vision-3.6. Given a service advisor or showcase visitor opens the workstation on mobile or desktop, when they navigate by pointer, touch, or keyboard, switch between dark and light themes, or open the built-in blueprint viewer, then Storage persists the chosen `"dark"` or `"light"` theme preference inside `quickbay-admin:v1`, defaulting to `"dark"` (or adopting `"light"` / `"dark"` from read-only `riftspec-v3-theme` on first launch when no `quickbay-admin:v1` entry exists, without ever writing to `riftspec-v3-theme`).
3. Defensive startup load and corruption recovery (`loadState(todayDate, opts)`):
   1. When `quickbay-admin:v1` is absent, seeds a fresh state using `createSampleAppointments(todayDate)` and initial theme (read-only `riftspec-v3-theme` fallback or `"dark"` default), attempts to persist it, and returns `{ state, health: "seeded" | "memory-only", notice }`.
   2. When `quickbay-admin:v1` holds valid v1 JSON passing allow-listed sanitization, returns `{ state, health: "available", notice: null }`.
   3. When `quickbay-admin:v1` holds invalid JSON, a non-plain-object root, unsupported `version`, or invalid appointment array structure, never throws; regenerates a clean sample shop day anchored to `todayDate`, overwrites corrupted storage safely, and returns `{ state, health: "recovered", notice: string }`.
4. Strict prototype-pollution-safe backup import (`importStateJson(rawJson, opts)`):
   1. Measures UTF-8 byte length via `TextEncoder` before calling `JSON.parse` and rejects any payload exceeding `65,536` bytes (64 KB) with `{ ok: false, error }`.
   2. Rejects non-string input, malformed JSON, non-plain-object roots, or `version !== 1`.
   3. Explicitly scans parsed objects using `Object.keys` / `Object.hasOwn` and rejects payloads carrying forbidden prototype-pollution keys (`__proto__`, `constructor`, `prototype`) as own properties at any object level.
   4. Extracts only allow-listed top-level fields (`version`, `theme`, `appointments`) and allow-listed appointment fields (`id`, `date`, `bayId`, `serviceId`, `startMin`, `durationMin`, `priceUsd`, `status`, `customerName`, `customerPhone`, `vehicleYear`, `vehicleMake`, `vehicleModel`, `licensePlate`, `notes`, `createdAt`, `updatedAt`), capping `appointments` at `250` records and enforcing unique non-blank `id` values.
   5. Validates every appointment against Catalog (`bayId`, `serviceId`, operating window) and Scheduler (`ALL_STATUSES`, field lengths, and `validateScheduleInvariants` for zero active overlaps and zero duplicate `in-bay` vehicles on any date and bay).
   6. Strips ASCII control characters (`0x00–0x08`, `0x0B–0x0C`, `0x0E–0x1F`, `0x7F`) from all imported strings and normalizes `durationMin` and `priceUsd` from Catalog if omitted on non-completed records.
5. Failed import atomicity: whenever `importStateJson` returns `{ ok: false, error }`, existing persisted state in `localStorage["quickbay-admin:v1"]` and in-memory state remain completely unchanged.
6. Private-mode and quota resilience: if any `storage.getItem`, `storage.setItem`, or `storage.removeItem` call throws `SecurityError`, `QuotaExceededError`, or any storage error, Storage catches the exception, preserves full in-memory operation, and returns `health: "memory-only"` with a plain-language notice so no user click ever crashes.
7. Confirmed sample-day reset guard: `resetState(todayDate, { confirmed, currentState, storage })` refuses to modify storage unless `confirmed === true`, returning `{ reset: false, state: currentState }`; when `confirmed === true`, it preserves the operator's active theme preference (or resets cleanly if requested), generates a fresh conflict-free schedule via `createSampleAppointments(todayDate)`, writes it to `quickbay-admin:v1` (or memory if unavailable), and returns `{ reset: true, state, health }`.

#### 5. Inside

1. Schema & prototype-safety sanitizer (piece), validating `version === 1`, allow-listed keys, forbidden prototype-key rejection, string control-character stripping, count caps, and Catalog plus Scheduler invariants.
2. Storage adapter guard (piece), wrapping Web Storage API reads, writes, and removals in `try/catch` with an injectable in-memory adapter for offline tests and read-only `riftspec-v3-theme` lookup.
3. Backup JSON codec (piece), producing formatted v1 JSON exports and validating untrusted UTF-8 import strings under the 64 KB cap.
4. Confirmed reset coordinator (piece), gating sample-day regeneration behind `{ confirmed: true }`.

#### 6. Limits

1. Raw backup import payloads exceeding `65,536` UTF-8 bytes (64 KB) are rejected before `JSON.parse` is invoked (Layer 1, vision-6.5).
2. Persisted and imported state enforces a maximum of `250` appointments, `80` characters for `customerName`, `20` characters for `customerPhone`, `40` characters each for `vehicleMake` and `vehicleModel`, `16` characters for `licensePlate`, and `280` characters for `notes` (Layer 1, vision-6.5).
3. Crafted payloads containing `__proto__`, `constructor`, `prototype`, malformed JSON, wrong schema versions, invalid bays or packages, or overlapping active bay bookings never throw uncaught exceptions, never pollute `Object.prototype`, and never overwrite existing valid state (Layer 1, vision-6.5).
4. Storage makes zero network calls, writes exclusively to `localStorage["quickbay-admin:v1"]`, and accesses `riftspec-v3-theme` strictly in read-only mode (Layer 1, vision-6.4).
5. Every Storage function runs deterministically in Node.js 20+ unit tests via an injectable storage adapter, including simulated `SecurityError` and `QuotaExceededError` failures (Layer 1, vision-6.7).

#### 7. Construction

1. Implement Storage as a zero-dependency ES module (`./src/storage.mjs`) using `STORAGE_KEY = "quickbay-admin:v1"`, `HOST_THEME_KEY = "riftspec-v3-theme"`, `SCHEMA_VERSION = 1`, `MAX_IMPORT_BYTES = 65536`, and `MAX_APPOINTMENTS = 250`, constructing sanitized objects via `Object.assign(Object.create(null), ...)` or explicit own-property allow-lists before returning plain objects. Reason: eliminates prototype pollution structurally and bounds storage footprint (detail.storage-6.1, detail.storage-6.2, detail.storage-6.3).
2. Measure UTF-8 byte length with `new TextEncoder().encode(rawJson).length` prior to `JSON.parse` and check parsed JSON via a reviver or recursive own-property inspection for `"__proto__"`, `"constructor"`, and `"prototype"` keys. Reason: ensures multi-byte Unicode payloads cannot bypass the 64 KB cap and rejects prototype-pollution attempts even when serialized explicitly in JSON text (detail.storage-6.1, detail.storage-6.3).
3. Accept an optional `storage` adapter (`{ getItem, setItem, removeItem }`, defaulting to a safe accessor around `globalThis.localStorage`) on `loadState`, `saveState`, `setThemePreference`, `saveAppointments`, `importStateJson`, and `resetState`. Reason: enables complete offline unit testing of corruption recovery, read-only `riftspec-v3-theme` seeding, and private-mode `SecurityError`/`QuotaExceededError` fallbacks (detail.storage-6.5).

#### 8. Costs

None.

#### 9. Risks

1. Given an operator imports a malicious or corrupted JSON file containing `__proto__` keys, HTML tags in notes, or double-booked bay schedules, when Storage parses it, then an unguarded importer could pollute prototypes, exhaust memory, or corrupt the live floor board. Severity: High. Answered by detail.storage-4.4, detail.storage-4.5, detail.storage-6.1, and detail.storage-6.3.
2. Given a browser runs in strict private mode or exhausts `localStorage` quota, when Storage attempts to read or write `quickbay-admin:v1`, then an uncaught `SecurityError` or `QuotaExceededError` would break startup or stage-progression buttons. Severity: Medium. Answered by detail.storage-4.6 and detail.storage-6.5.
3. Given an accidental call triggers `resetState`, when no confirmation guard exists inside Storage, then the advisor's active schedule edits could be silently wiped. Severity: Medium. Answered by detail.storage-4.7.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. A bounded schedule of up to 250 appointments serializes well within 64 KB for typical shop backup use (roughly 200 to 250 bytes per appointment record, averaging ~45 KB at 200 visits) and fits comfortably inside standard 5 MB browser `localStorage` quotas. Basis: compact flat appointment JSON records without embedded binary blobs. If wrong: `MAX_IMPORT_BYTES` and `MAX_APPOINTMENTS` would be tuned or split into per-month archives.

#### 12. Decisions

1. Read `riftspec-v3-theme` only as a one-way initial theme fallback when `quickbay-admin:v1` does not yet exist, and default to `"dark"` when neither key is present. Reason: honors Obsidian Dark as the Operate-mode default while respecting a `riftspec.com` visitor's existing theme preference without cross-polluting the host site's storage key.
2. Preserve the operator's currently selected theme (`"dark"` or `"light"`) when confirming a sample-day schedule reset. Reason: advisors resetting demo appointments back to a clean shop day expect schedule data to reset without jarring visual theme flashes.
3. Reject backups containing overlapping active bay slots or duplicate `in-bay` vehicles during import rather than silently dropping or auto-shifting appointments. Reason: prevents silent data loss or unexpected customer rescheduling when restoring a shop backup.
