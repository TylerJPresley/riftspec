# Explore Conway

Status: Approved

## Layer 3: Detail

Scope: Storage part only, covering browser-local persistence under `explore-conway:v1`, legacy-field tolerance, defensive recovery, backup export/import, and confirmed reset.

### Storage (part)

#### 1. Responsibility

Owns client-side persistence of personal explorer state (`favorites`, `visited`, `notes`, and `theme`) under a versioned schema key, backward-tolerant loading of legacy extra fields, defensive recovery from corrupted or unavailable browser storage, strict allow-list validation of JSON backup exports and imports, and confirmation-gated full reset.

#### 2. Concepts and states

1. **Storage key and version:** `STORAGE_KEY = "explore-conway:v1"` and `SCHEMA_VERSION = 1`.
2. **Persisted state object:** `{ version: 1, theme: "system" | "dark" | "light", favorites: string[], visited: string[], notes: Record<string, string> }`.
3. **Storage health state:** `"available"` (reads and writes succeed in `localStorage`), `"recovered"` (corrupted or incompatible stored JSON was cleanly reset without crashing), or `"memory-only"` (`localStorage` threw `SecurityError` or `QuotaExceededError` and the session continues in memory).
4. **Import result:** `{ ok: true, state, warnings: string[] }` on valid allow-listed import, or `{ ok: false, error: string }` on rejection with existing persisted state untouched.

#### 3. Seams

1. UI to Storage, offers: functions `createDefaultState()`, `loadState(opts)`, `saveState(state, opts)`, `toggleFavorite(state, venueId)`, `toggleVisited(state, venueId)`, `setVenueNote(state, venueId, note)`, `setThemePreference(state, theme)`, `exportStateJson(state)`, `importStateJson(rawJson, opts)`, and `resetState(opts)`; needs: user mutations, raw backup text on import, and `{ confirmed: true }` before clearing state.
2. Storage to Catalog, needs: `validVenueIds` (Set of recognized venue IDs) from structure-5.1 to validate and prune unrecognized venue references during load and import.
3. Storage to the visitor's browser, offers and needs: calls to the Web Storage API (`window.localStorage.getItem`, `setItem`, `removeItem`) per the WHATWG HTML Living Standard (Web Storage, accessed 2026-12-18), catching `SecurityError` and `QuotaExceededError` cleanly.

#### 4. Rules

1. Realizes vision-3.3. Given the explorer wants to track places they like or have already visited, when they mark a venue as a favorite, toggle visited status, or write a short personal note, then Storage updates the deduplicated `favorites` or `visited` arrays (accepting only valid venue IDs) or stores a sanitized plain-text note (removing ASCII control characters except newline/space, trimming, capping at 280 characters, and deleting the key when empty), and persists the updated v1 state immediately.
2. Realizes vision-3.4. Given the explorer wants to back up, move, or clear their saved personal state, when they export a backup file, import a previously saved file, or confirm a reset, then Storage outputs formatted v1 JSON on export, validates imported JSON against strict allow-list and cap rules before applying it, and clears state only when `confirmed === true` is explicitly passed to `resetState`.
3. Defensive startup recovery and legacy-field tolerance: when `loadState` reads missing data, it returns `{ state: createDefaultState(), health: "available", notice: null }`; when it reads a valid `version: 1` object containing extra legacy keys such as `savedItineraries`, it silently ignores the extra keys, retains valid `theme`, `favorites`, `visited`, and `notes`, and returns `health: "available"` without breaking or alerting as corruption; when it reads invalid JSON, a non-plain-object value, or an unsupported `version`, it never throws and returns `{ state: createDefaultState(), health: "recovered", notice: string }` while overwriting corrupted storage cleanly.
4. Strict backup import validation (`importStateJson`): rejects raw input exceeding `65,536` UTF-8 bytes before calling `JSON.parse`; rejects invalid JSON, non-plain-object roots, or `version !== 1`; silently ignores unknown or legacy top-level keys (including `savedItineraries`) and explicitly rejects/ignores `__proto__`, `constructor`, and `prototype` keys; validates `theme` (`"system" | "dark" | "light"`), caps `favorites` and `visited` at 100 entries each (pruning unknown venue IDs with a warning), and caps `notes` at 100 entries and 280 characters per note (keeping only known venue IDs).
5. Failed import atomicity: if `importStateJson` returns `{ ok: false, error }`, current persisted state in `localStorage` is left completely unchanged.
6. Storage-unavailable resilience: if the storage adapter throws `SecurityError` or `QuotaExceededError` on `getItem`, `setItem`, or `removeItem`, Storage catches the error, keeps state operations functioning in memory, and reports `health: "memory-only"` with a calm notice so the UI never crashes.
7. Confirmed reset guard: `resetState({ confirmed, storage })` refuses to clear storage unless `confirmed === true`, returning `{ reset: false, state: currentState }`; when `confirmed === true`, it removes `"explore-conway:v1"` from storage and returns `{ reset: true, state: createDefaultState() }`.
8. Control-character and markup neutrality: Storage stores all venue notes strictly as inert plain-text strings with ASCII control characters (`0x00–0x08`, `0x0B–0x0C`, `0x0E–0x1F`, `0x7F`) stripped; Storage never executes, evaluates, or HTML-interprets persisted strings.

#### 5. Inside

1. Schema sanitizer (piece), validating `version === 1`, allow-listed fields (`theme`, `favorites`, `visited`, `notes`), legacy-field tolerance, type constraints, size/count caps, and Catalog venue ID membership.
2. Storage adapter wrapper (piece), guarding `localStorage` calls with `try/catch` and allowing an injectable in-memory adapter for offline tests.
3. State mutator (piece), providing pure immutable helpers for favorites, visited toggles, venue notes, and theme preference.
4. Backup codec (piece), serializing pretty-printed v1 JSON exports and validating untrusted JSON import payloads with clear error and warning messages.

#### 6. Limits

1. Imported backup files larger than `65,536` bytes (64 KB) are rejected before JSON parsing (Layer 1, vision-6.4).
2. State bounds are strictly enforced: maximum `280` characters per venue note and `100` entries per `favorites`, `visited`, or `notes` collection (Layer 1, vision-6.3).
3. Corrupted JSON, wrong schema versions, legacy extra fields (`savedItineraries`), non-string values, or `__proto__` payloads never throw uncaught exceptions and never pollute `Object.prototype` (Layer 1, vision-6.4).
4. Storage makes zero network calls and writes strictly to `"explore-conway:v1"` in browser-local storage (Layer 1, vision-6.3).
5. Every Storage function runs deterministically in Node.js unit tests via an injectable storage adapter (Layer 1, vision-6.7).

#### 7. Construction

1. Implement Storage as a zero-dependency ES module (`./src/storage.mjs`) using `STORAGE_KEY = "explore-conway:v1"` and `SCHEMA_VERSION = 1`, extracting only allow-listed top-level fields (`version`, `theme`, `favorites`, `visited`, `notes`) so legacy fields like `savedItineraries` are silently ignored, and constructing sanitized `notes` maps with explicit `Object.hasOwn` filtering and forbidden-key checks (`__proto__`, `constructor`, `prototype`). Reason: prevents prototype pollution, maintains seamless backward tolerance for existing `explore-conway:v1` storage, and satisfies strict import sanitization (detail.storage-4.3, detail.storage-6.1, detail.storage-6.3).
2. Measure raw import byte length via `new TextEncoder().encode(rawJson).length` before `JSON.parse` so multi-byte UTF-8 payloads cannot bypass the 64 KB cap. Reason: enforces the byte limit accurately across ASCII and Unicode inputs (detail.storage-6.1).
3. Accept an optional `storage` adapter parameter (`{ getItem, setItem, removeItem }`, defaulting to `globalThis.localStorage`) on `loadState`, `saveState`, and `resetState`. Reason: enables 100% offline unit tests including simulated `QuotaExceededError`, `SecurityError`, and legacy-field load paths (detail.storage-6.5).
4. On initial load when `"explore-conway:v1"` does not yet exist, optionally read `riftspec-v3-theme` in read-only mode to seed the initial `theme` preference (`"dark"` or `"light"`) without ever writing to `riftspec-v3-theme`. Reason: maintains seamless theme continuity when arriving from `riftspec.com` while keeping all demo writes isolated to `"explore-conway:v1"` (detail.storage-6.4).

#### 8. Costs

None.

#### 9. Risks

1. Given an explorer imports a malformed, oversized, or crafted JSON file containing HTML tags or `__proto__` keys, when Storage parses it, then an unguarded parser could exhaust memory, corrupt existing saved data, or pollute object prototypes. Severity: High. Answered by detail.storage-4.4, detail.storage-4.5, detail.storage-6.1, and detail.storage-6.3.
2. Given a browser disables `localStorage` in strict private mode or hits storage quota, when Storage attempts to read or write `"explore-conway:v1"`, then an unhandled exception would break page load or button clicks. Severity: Medium. Answered by detail.storage-4.6.
3. Given a returning visitor has an earlier `explore-conway:v1` entry containing a legacy `savedItineraries` property, when the simplified app loads their browser storage, then strict unknown-key rejection could unnecessarily wipe their saved favorites, visited places, and notes. Severity: Medium. Answered by detail.storage-4.3 and detail.storage-7.1.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. A visitor's personal state (up to 32 notes of 280 characters plus favorites and visited lists) stays under 20 KB, well inside standard 5 MB browser `localStorage` limits. Basis: worst-case bounded v1 state serializes to roughly 12 KB of JSON. If wrong: cap limits or IndexedDB fallback would be evaluated.

#### 12. Decisions

1. Keep the existing versioned JSON key (`"explore-conway:v1"`) and silently ignore legacy `savedItineraries` fields rather than bumping to a breaking v2 key. Reason: preserves existing visitors' favorites, visited markers, venue notes, and theme preferences seamlessly without migration data loss.
2. Enforce `{ confirmed: true }` inside Storage's `resetState` function in addition to UI confirmation. Reason: provides defense in depth so no accidental call can silently erase a visitor's saved state.
