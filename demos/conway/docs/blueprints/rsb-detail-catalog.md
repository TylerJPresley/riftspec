# Explore Conway

Status: Approved

## Layer 3: Detail

Scope: Catalog part only, grounded in the verified Conway CVB primary-source dataset (verified 2026-12-18).

### Catalog (part)

#### 1. Responsibility

Owns the verified 32-venue Conway, Arkansas static business listing dataset, CVB category and broad picker-group metadata, hard 4.0-star quality-floor and schema validation, and pure multi-criteria directory filtering, answering for accurate, open, well-formed business listing data across the entire application.

#### 2. Concepts and states

1. **Venue record:** an immutable object with `id` (unique kebab-case string), `name` (business name string), `category` (one of 7 CVB category IDs), `rating` (number `>= 4.0` and `<= 5.0`), `ratingSource` (string), `price` (`"Free"`, `"$"`, `"$$"`, or `"$$$"`), `area` (string), `address` (string), `phone` (verified phone number string or empty string `""` for parks, trails, and venues without a dedicated public phone line), `hours` (concise human-readable operating hours string including day-of-week closures), `website` (verified `https://` URL string or empty string `""` when no official website exists), `menuUrl` (verified `https://` menu or online-ordering URL string on all 17 Food & Drink venues, or empty string `""` on non-food venues), `summary` (string), `familyFriendly` (boolean), and `image` (`{ src, alt, kind, credit, creditUrl }` where `src` is a relative `./assets/images/<file>.webp` path, `alt` is a non-blank string, `kind` is `"photo"` or `"illustration"`, `credit` is an attribution string or empty string, and `creditUrl` is empty or an `https://` URL).
2. **Dataset metadata (`CATALOG_META`):** `{ city: "Conway, AR", lastVerified: "2026-12-18", ratingFloor: 4.0, venueCount: 32, disclaimer: string }` providing verification transparency and the live hours/ratings disclaimer.
3. **CVB category definition:** ordered list of 7 objects `{ id, label }`: `coffee-bakeries` ("Coffee, Roasters & Bakeries"), `dining` ("Local Dining & Restaurants"), `breweries-nightlife` ("Craft Breweries, Pubs & Live Music"), `outdoors-trails` ("Parks, Lakes & Trails"), `arts-culture` ("Arts, Museums & Performance"), `shopping` ("Downtown Shopping & Boutiques"), and `active-recreation` ("Active Recreation, Ranges & Family Fun").
4. **Picker group definition:** ordered list of 4 broad selection group objects `{ id, label, description, categories }`: `food` ("Food & Drink", categories `["dining", "coffee-bakeries", "breweries-nightlife"]`), `things-to-do` ("Stuff to Do", categories `["outdoors-trails", "arts-culture", "shopping", "active-recreation"]`), `family` ("Family Fun", matching `familyFriendly === true`), and `any` ("Surprise Me (All)", matching all 32 venues).
5. **Directory filter query:** `{ search, category, price, minRating, familyOnly, hideVisited, visitedIds }` where omitted fields default to unfiltered values (`search: ""`, `category: "all"`, `price: "all"`, `minRating: 4.0`, `familyOnly: false`, `hideVisited: false`, `visitedIds: []`).

#### 3. Seams

1. UI to Catalog, offers: pure synchronous functions `filterVenues(query)`, `getCatalogMeta()`, `getCategories()`, `getPickerGroups()`, and `getVenueById(id)`; needs: a directory filter query object and visited venue ID collection.
2. Planner to Catalog, offers: the validated read-only venue array `getVenues()`, `getVenueById(id)`, `getCategories()`, and `getPickerGroups()`.
3. Storage to Catalog, offers: `getValidVenueIds()` returning a read-only set of recognized venue IDs for state and backup sanitization.
4. The site maintainer to Catalog, needs: verified open Conway business listing records audited against primary local destination sources with updated `lastVerified` date whenever data changes.

#### 4. Rules

1. Realizes vision-3.1. Given the explorer wants to browse verified Conway businesses and places, when they search by text or filter by category, price tier, minimum rating, family suitability, or unvisited status, then Catalog evaluates every active criterion as a logical AND and returns only matching open venues rated at least 4.0 stars with complete verified listing fields.
2. `validateCatalog(venues)` inspects every record and returns `{ valid, errors }`: it fails if any venue has `rating < 4.0` or `rating > 5.0` or non-finite rating, a missing or blank required string (`id`, `name`, `ratingSource`, `area`, `address`, `hours`, `summary`), a duplicate `id`, an unknown `category` or `price`, a non-string `phone` (or a non-empty `phone` containing characters outside `[0-9+().\-\s]` or fewer than 7 digits), a non-string `website` (or a non-empty `website` that does not start with `https://`), a non-string `menuUrl` (or a non-empty `menuUrl` that does not start with `https://`), a non-boolean `familyFriendly`, or an invalid `image` object (`src` not matching `./assets/images/<name>.webp`, blank `alt`, `kind` outside `["photo", "illustration"]`, non-string `credit`, or a non-empty `creditUrl` that is not a valid `https://` URL).
3. Text `search` is trimmed and matched case-insensitively as a substring against `name`, `summary`, `area`, `address`, `hours`, and `phone`; empty or whitespace-only `search` matches all venues.
4. `minRating` accepts `4.0`, `4.5`, or `4.8` and keeps venues with `venue.rating >= effectiveMinRating`, clamping any numeric input below `4.0` up to `4.0` so no sub-4.0 venue can ever be requested or returned.
5. `category` matches `"all"`, any exact CVB category ID, or broad group `"food"` (`dining`, `coffee-bakeries`, `breweries-nightlife`) and `"things-to-do"` (`outdoors-trails`, `arts-culture`, `shopping`, `active-recreation`); `price` matches exactly when set to a value other than `"all"`.
6. When `familyOnly` is `true`, Catalog keeps only venues with `venue.familyFriendly === true`; when `hideVisited` is `true`, Catalog excludes any venue whose `id` is in `visitedIds`.
7. Operational transparency is embedded in the verified dataset: every venue carries concise verified `hours` explicitly capturing day-of-week closures (such as Sunday closures on `pasta-grill` and `leflers-fashion`, Monday closures on `the-rogue-roundabout`, `streetside-creperie`, `good-day-pottery`, and `shoothouse-usa`, weekday-lunch schedule on `hollys-country-cooking`, Wed–Sat evenings on `kings-live-music`, and Wed–Sun hours on `fiocchi-shooting-sports-complex`), `fiocchi-shooting-sports-complex` discloses `Lake Conway / Mayflower (~12 mi SE of Downtown Conway)` in `area` and notes bring-own-gear/ammo requirements in `summary`, venues with public phone lines or official sites carry verified `phone` and `https://` `website` fields (with `""` only where parks, trails, or venues have none), and all 17 Food & Drink venues (`coffee-bakeries`, `dining`, `breweries-nightlife`) carry verified `https://` `menuUrl` fields (with `""` on the 15 non-food venues).
8. `filterVenues` returns a fresh array sorted deterministically by `rating` descending, then `name` ascending (`localeCompare` with `"en"` base sensitivity), so identical queries always return identical ordering.

#### 5. Inside

1. Verified venue registry (piece), holding the 32 canonical open Conway business listing records and `CATALOG_META`.
2. Taxonomy registry (piece), holding the 7 CVB category definitions and 4 broad picker-group definitions.
3. Catalog validator (piece), verifying schema completeness, unique IDs, phone formatting, `https://` website and menu URLs, local WebP image paths, and the hard `>= 4.0` rating floor.
4. Directory filter engine (piece), applying multi-criteria predicates and deterministic sorting without mutating stored records.

#### 6. Limits

1. Every venue in the primary dataset is verified open, carries non-blank `name`, `ratingSource`, `area`, `address`, `hours`, and `summary`, and satisfies `rating >= 4.0` and `rating <= 5.0`, with zero permanently closed or sub-4.0 venues included (Layer 1, vision-6.1).
2. The primary dataset holds exactly 32 venues covering all 7 CVB categories (5 `coffee-bakeries`, 8 `dining`, 4 `breweries-nightlife`, 4 `outdoors-trails`, 3 `arts-culture`, 3 `shopping`, 5 `active-recreation`), providing 17 `food` venues, 15 `things-to-do` venues, and 32 venues under `any` (Layer 1, vision-5.1).
3. `filterVenues` executes synchronously over the 32-venue dataset in under 5 ms with zero network calls and zero DOM references (Layer 1, vision-6.6).
4. Catalog imports cleanly in both Node.js 20+ unit tests and browser ES modules with zero external runtime dependencies (Layer 1, vision-6.7).

#### 7. Construction

1. Implement Catalog with a canonical static JSON dataset (`./data/venues.json` holding the 32 verified records plus `meta`, `categories`, and `pickerGroups`) and a zero-dependency ES module (`./src/catalog.mjs` exporting `loadCatalog`, `setCatalogData`, `validateCatalog`, `getVenues`, `getVenueById`, `getValidVenueIds`, `getCategories`, `getPickerGroups`, `getCatalogMeta`, and `filterVenues`, auto-loading via `node:fs` in Node.js and via relative `fetch` in browsers). Reason: satisfies static portability (vision-6.2) and offline deterministic testability (detail.catalog-6.4).
2. Populate `./data/venues.json` from the 32 verified Conway venues (`lastVerified: "2026-12-18"`), setting `disclaimer` to `"Hours, seasonal schedules, contact info, and star ratings can change—confirm directly with venues before heading out."`, populating verified `phone`, `hours`, `website`, `menuUrl` (17/17 Food & Drink venues with `""` for the remaining 15), `address`, and Mayflower distance metadata, and attaching local `800×450` WebP `image` metadata (6 Wikimedia Commons CC BY-SA landmark photos with author/license/Commons URL attribution and 7 cohesive editorial category illustrations covering the remaining 26 venues). Reason: meets the quality floor, local-only portability, and operational transparency limits (detail.catalog-6.1, detail.catalog-6.2).
3. Deep-freeze exported venue objects and arrays with `Object.freeze` during module initialization so callers cannot mutate canonical records in place. Reason: protects the shared venue catalog contract (structure-5.1).

#### 8. Costs

None.

#### 9. Risks

1. Given a future dataset edit introduces a typo, a closed venue, an invalid phone string, an `http://` or `javascript:` website link, or a rating below 4.0, when the static files are built or tested, then invalid data could enter listings or weaken link safety. Severity: Medium. Answered by detail.catalog-4.2 and detail.catalog-6.1.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. The 32-venue dataset with rich business listing fields stays compact (under 50 KB uncompressed) so bundling it as a static JSON file adds negligible load time without pagination or remote fetches. Basis: 32 structured JSON objects with contact details, concise hours, summaries, and local image metadata serialize to ~36 KB. If wrong: Catalog would split into chunked static data files.

#### 12. Decisions

1. Store `phone`, `hours`, `website`, and `menuUrl` as dedicated first-class fields on every venue record (allowing empty string `""` for `phone` or `website` only on parks, trails, or venues without one, and for `menuUrl` on non-food venues) rather than burying contact info, menus, or schedules inside `summary`. Reason: enables clean structured schedule rows, clickable `tel:` and `https://` links (including direct Food & Drink menus), and searchable hours without fragile string scraping.
2. Sort directory results by rating descending and then name ascending by default. Reason: surfaces Conway's highest-rated open spots cleanly while keeping ordering completely deterministic for tests and users.
3. Pair 6 real Wikimedia Commons CC BY-SA Conway landmark photos (`kind: "photo"`) with 7 cohesive local category editorial illustrations (`kind: "illustration"`) stored as local `800×450` `.webp` files under `./assets/images/`. Reason: eliminates hotlinked external images and broken third-party URLs while keeping visual polish and verifiable license attribution across every venue card.
