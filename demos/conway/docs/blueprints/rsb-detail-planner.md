# Explore Conway

Status: Approved

## Layer 3: Detail

Scope: Planner part only, covering the random category picker across broad groups and individual CVB categories.

### Planner (part)

#### 1. Responsibility

Runs the random category picker across four broad groups (`food`, `things-to-do`, `family`, `any`) and all seven individual CVB categories, applying optional price filtering, visited-fallback recovery, anti-repeat exclusion, and deterministic randomness injection.

#### 2. Concepts and states

1. **Picker selection (`selection`):** one of 11 valid keys—4 broad groups (`"food"` for Food & Drink, `"things-to-do"` for Stuff to Do, `"family"` for Family Fun, `"any"` for Surprise Me (All)) or any of the 7 individual CVB category IDs (`"coffee-bakeries"`, `"dining"`, `"breweries-nightlife"`, `"outdoors-trails"`, `"arts-culture"`, `"shopping"`, `"active-recreation"`).
2. **Picker options:** `{ venues, selection, price, skipVisited, visitedIds, lastVenueId, rng }` where omitted fields default to `selection: "any"`, `price: "all"`, `skipVisited: false`, `visitedIds: []`, `lastVenueId: null`, and `rng: Math.random`.
3. **Picker result:** `{ selection, venue, candidateCount, fallbackUsed, notice }` where `venue` is a verified venue record or `null` when zero venues match the selection and price filter, `candidateCount` is the total number of eligible candidates in the resolved pool before anti-repeat exclusion, `fallbackUsed` is `true` when `skipVisited` fell back to already-visited venues, and `notice` is a human-readable status message or `null`.
4. **Random generator (`rng`):** optional zero-argument function returning a floating-point number in `[0, 1)`, defaulting to `Math.random`.

#### 3. Seams

1. UI to Planner, offers: pure synchronous functions `pickRandomVenue(options)` and `getPickerOptions()` returning structured picker metadata and single-venue selection results with explicit fallback notices; needs: `selection`, optional `price` tier, `skipVisited` flag, `visitedIds`, and `lastVenueId` (for anti-repeat).
2. Planner to Catalog, needs: the validated venue array (`getVenues`), category list (`getCategories`), and broad picker-group list (`getPickerGroups`) established in structure-5.1 and structure-5.2.

#### 4. Rules

1. Realizes vision-3.2. Given the explorer wants an instant random pick without scrolling the full list, when they choose a broad category group or specific CVB category with optional price and skip-visited filters and trigger the random picker, then Planner resolves the matching candidate pool, narrows by optional `price`, applies `skipVisited` with automatic fallback plus notice if all matching venues are visited, excludes `lastVenueId` whenever two or more candidates remain, and returns one selected venue via `rng`.
2. Selection pool resolution rules:
   1. `"food"` (Food & Drink) selects venues where `venue.category` is one of `"dining"`, `"coffee-bakeries"`, or `"breweries-nightlife"`.
   2. `"things-to-do"` (Stuff to Do) selects venues where `venue.category` is one of `"outdoors-trails"`, `"arts-culture"`, `"shopping"`, or `"active-recreation"`.
   3. `"family"` (Family Fun) selects venues where `venue.familyFriendly === true`.
   4. `"any"` (Surprise Me (All)) selects all verified venues in `venues`.
   5. Any of the 7 individual CVB category IDs (`"coffee-bakeries"`, `"dining"`, `"breweries-nightlife"`, `"outdoors-trails"`, `"arts-culture"`, `"shopping"`, `"active-recreation"`) selects venues where `venue.category === selection`.
3. Optional price filter: when `price` is `"Free"`, `"$"`, `"$$"`, or `"$$$"`, only venues with `venue.price === price` remain eligible; when `price` is `"all"` or omitted, all price tiers remain eligible.
4. Empty match handling: if zero venues match the chosen selection and `price` filter (before visited exclusion), `pickRandomVenue` returns `{ selection, venue: null, candidateCount: 0, fallbackUsed: false, notice: "No venues match that category and price filter." }`.
5. Visited exclusion and graceful fallback: when `skipVisited` is `true`, Planner filters out venues whose `id` is in `visitedIds`; if at least one unvisited venue remains, Planner draws from the unvisited pool with `fallbackUsed: false` and `notice: null`; if zero unvisited venues remain while the selection-and-price pool is non-empty, Planner falls back to the full matching pool with `fallbackUsed: true` and a clear `notice` informing the explorer that all matching places have already been visited.
6. Anti-repeat exclusion: when `lastVenueId` is provided and `candidateCount >= 2`, Planner excludes `lastVenueId` from the final draw pool so consecutive spins never repeat the immediately shown venue; when `candidateCount === 1`, Planner returns that single matching venue without error.
7. Invalid selection handling: if `selection` is not one of the 4 broad picker groups or 7 CVB category IDs, `pickRandomVenue` throws an explicit `RangeError` naming the unknown selection so callers and tests catch invalid configuration immediately.
8. Safe RNG clamping: any value returned by an injected `rng` is clamped to `[0, 0.999999999999]` (falling back to `0` if non-finite) so out-of-range mock functions never produce out-of-bounds array indices.

#### 5. Inside

1. Selection pool resolver (piece), mapping broad groups and individual CVB category IDs onto matching verified venues.
2. Filter and visited-fallback processor (piece), applying optional price filtering, visited exclusion, and graceful fallback notices.
3. Anti-repeat random selector (piece), excluding `lastVenueId` when `candidateCount >= 2` and picking one venue deterministically via clamped `rng`.

#### 6. Limits

1. `pickRandomVenue` never returns a venue outside the chosen broad group, specific CVB category, or active `price` filter (Layer 1, vision-5.2).
2. `pickRandomVenue` never repeats `lastVenueId` whenever `candidateCount >= 2` (Layer 1, vision-5.2).
3. `pickRandomVenue` completes synchronously in under 5 ms with zero DOM or network dependencies (Layer 1, vision-6.6).
4. Injecting a deterministic `rng` produces byte-identical picks across repeated test runs (Layer 1, vision-6.7).

#### 7. Construction

1. Implement Planner as a zero-dependency ES module (`./src/planner.mjs`) exporting `BROAD_PICKER_GROUPS`, `getPickerOptions()`, and `pickRandomVenue({ venues, selection, price, skipVisited, visitedIds, lastVenueId, rng })`. Reason: meets offline deterministic testability (detail.planner-6.4) and pure module boundaries (structure-11.1, structure-11.2).
2. Default `venues` to `getVenues()` from Catalog when omitted while accepting an injected venue list for unit tests. Reason: keeps production calls concise while letting unit tests exercise edge cases such as single-venue pools, price mismatches, and all-visited fallback.
3. Compute the selected venue index as `Math.floor(clampedRng * drawPool.length)` against the anti-repeat-filtered `drawPool` while reporting `candidateCount` as the resolved eligible pool size before anti-repeat exclusion. Reason: gives UI an accurate matching-pool count while guaranteeing anti-repeat behavior whenever `candidateCount >= 2` (detail.planner-6.2).

#### 8. Costs

None.

#### 9. Risks

1. Given an explorer marks every venue in a chosen category or group as visited and turns on "skip visited", when they trigger the random picker, then strict exclusion would yield an empty card despite valid venues existing. Severity: Medium. Answered by detail.planner-4.5.
2. Given an explorer combines a narrow specific category and a strict price tier (such as `arts-culture` with `$$$`), when zero venues match that combination, then an unguarded random draw could return `undefined` or crash rendering. Severity: Low. Answered by detail.planner-4.4.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. Every broad picker group (`food`, `things-to-do`, `family`, `any`) and every individual CVB category contains at least 3 verified open venues in the primary Conway dataset. Basis: the verified 32-venue Conway dataset holds 3 to 8 venues per CVB category, 17 under `food`, 15 under `things-to-do`, and 32 under `any`. If wrong: categories with fewer than 2 venues would still work cleanly without anti-repeat error under detail.planner-4.6.

#### 12. Decisions

1. Support both broad groups (`food`, `things-to-do`, `family`, `any`) and all 7 individual CVB categories inside a single `pickRandomVenue` interface rather than exposing separate picker functions per mode. Reason: keeps the API uniform for UI controls and unit tests while letting explorers pick broadly ("Food & Drink" or "Stuff to Do") or drill into a specific category ("Coffee, Roasters & Bakeries").
2. Keep anti-repeat (`lastVenueId` exclusion) active only when `candidateCount >= 2`. Reason: prevents returning an empty result when a strict category-and-price combination narrows the pool to a single venue.
