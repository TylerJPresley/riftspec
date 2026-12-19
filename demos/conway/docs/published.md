# Explore Conway: Product & Architecture Specification

## Executive Overview

Explore Conway is a self-contained, zero-backend local visitor guide for Conway, Arkansas, built to help residents, visiting families, and weekend travelers choose a verified spot to eat or explore in seconds. Rather than aggregating unvetted listings or locking recommendations behind user accounts and cloud APIs, the application curates thirty-two verified open venues rated 4.0 stars or higher across seven destination categories benchmarked against city convention and visitors bureaus.

The site runs as static files hosted both under `/demos/conway/` on `riftspec.com` and at the root of any standalone static web server. Every listing exposes complete actionable details up front—business name, star rating and source, price tier, neighborhood area, street address, operating hours, verified phone number and official website where applicable, direct menu links for every food and drink spot, zero-API directions, family suitability, and local imagery—paired with a one-click random category picker and private browser-local favorites, visited markers, and venue notes.

### Scope Boundaries

Explore Conway focuses strictly on verified local discovery, quick random selection, and device-local bookmarking. The application deliberately excludes multi-stop themed itinerary builders, dark-mode theme switching across the page body, live real-time restaurant hours or table reservations, user accounts or cloud synchronization, server-side APIs or databases, interactive turn-by-turn map SDKs, public user reviews, and any venue rated below 4.0 stars or verified closed.

## Users and Operating Context

Three distinct audiences rely on the guide. Explorers—local residents and visiting families—use it on phones and desktops to browse verified venues, filter by category or price, spin the random category picker when undecided, and keep personal notes and visited checkmarks across repeat visits. Showcase visitors arrive from `riftspec.com` to inspect a real static web application generated directly from a three-layer Riftspec Blueprint stack. Finally, the site maintainer refreshes verified business listings periodically and hosts the static bundle at zero incremental runtime cost.

Because explorers may open the guide on cellular connections or in strict private browsing sessions, the application operates without external CDNs, remote fonts, paid map scripts, or backend services. Where a venue sits just outside Conway city limits—specifically near Mayflower—listings disclose that distance transparently so visitors are never surprised when starting directions.

## System Architecture

To keep business logic verifiable offline without a browser, Explore Conway divides cleanly into four parts with strict boundaries. Three pure, DOM-free JavaScript modules—Catalog, Planner, and Storage—hold every rule governing venue data, random selection, and persistence, while a single browser-bound UI module coordinates rendering and user interaction.

Catalog owns the canonical thirty-two-venue dataset, category metadata, rating-floor validation, and deterministic multi-criteria filtering. Planner owns the random category picker, resolving broad groups and individual categories, enforcing optional price and skip-visited rules, preventing back-to-back repeats, and accepting an injectable random number generator for deterministic testing. Storage owns browser-local persistence under the versioned `"explore-conway:v1"` key, handling schema validation, legacy-field migration, allow-listed JSON backup export and import, and confirmed resets. UI orchestrates Catalog, Planner, and Storage to render the daylight Obsidian Light interface, the scoped dark scenic hero, accessible native dialogs, and zero-API Google Maps directions links.

## Core Capabilities

### Curated Directory and Verified Business Details

Catalog enforces a strict 4.0-star minimum rating floor and excludes closed venues at load and validation time. Each venue record stores structured `phone`, `hours`, `website`, and `menuUrl` fields directly rather than burying schedules or links inside summary text, allowing the interface to render aligned day-by-day hours with current-day highlighting, clickable `tel:` phone links, verified `https://` websites, and direct menu links across all seventeen food and drink venues.

Directory queries filter across search terms (matching name, summary, area, street address, hours, and phone), category or broad group, price tier, rating floor, family-friendly suitability, and visited state using logical AND evaluation. Results sort deterministically by star rating descending and then business name ascending. Every venue pairs with a local `800×450` WebP asset stored under `./assets/images/`, combining six Wikimedia Commons CC BY-SA Conway landmark photographs with seven cohesive category illustrations so the site never hotlinks fragile third-party images.

### Random Category Picker

When explorers want an immediate suggestion instead of scrolling a full directory, Planner resolves either a broad group or a specific destination category through one uniform picker interface.

| Selection Tier | Options Available |
| --- | --- |
| Broad groups | Food & Drink, Stuff to Do, Family Fun, Surprise Me (All) |
| Individual categories | Coffee & Bakeries, Local Dining, Breweries & Nightlife, Parks & Trails, Arts & Culture, Shopping, Active & Ranges |

Explorers can refine draws by price tier and toggle a "skip places I've been" filter. When two or more venues match, Planner excludes the previously shown spot so consecutive spins never repeat immediately. If a narrow combination such as a single category paired with an upscale price tier yields zero matches, Planner returns a structured empty-match state cleanly rather than throwing an error. When every matching venue has already been marked visited, Planner gracefully falls back to the full matching pool and returns a clear notice explaining why a visited spot appeared.

### Browser-Local Personal State and Safe Backups

Storage persists favorites, visited checkmarks, short personal venue notes, and theme preference strictly inside the visitor's browser under `"explore-conway:v1"`, making zero network calls. Collections are strictly bounded to 100 entries each, and individual venue notes are capped at 280 characters with control characters stripped. Returning visitors who hold an older `"explore-conway:v1"` record containing legacy itinerary fields are migrated transparently without losing their saved spots.

Visitors can export their personal state as a JSON backup or import a saved file to transfer preferences across devices. Before invoking `JSON.parse`, Storage rejects any payload exceeding 65,536 UTF-8 bytes (64 KB). Validated imports prune stale or unknown venue identifiers against Catalog, ignore `__proto__` or malformed keys without polluting `Object.prototype`, and leave existing saved state intact whenever a file fails validation. If strict private browsing raises a `SecurityError` or storage quota is exceeded, the application falls back cleanly to an in-memory session with a visible status notice. Resetting saved state requires both an explicit native `<dialog>` confirmation in UI and `{ confirmed: true }` inside Storage.

### Daylight Editorial Interface and Security Posture

Explore Conway renders as a daylight Obsidian Light visitor guide anchored by a scoped dark golden-hour hero, preserving all 106 WCAG 2.1 AA (`>= 4.5:1` normal text, `>= 3:1` large text) and 1.4.11 (`>= 3:1` control borders and focus indicators) contrast pairs embedded directly in `./theme.css`. Layouts maintain zero horizontal overflow from `320px` through `1440px`, enforce `44px` minimum touch targets on mobile viewports alongside compact fine-pointer controls on desktop, provide visible `2px` `:focus-visible` outlines, and disable transitions cleanly when `prefers-reduced-motion: reduce` is active.

To eliminate stored and self-XSS structurally, UI builds every dynamic element through a lightweight `document.createElement` and `textContent` helper with zero uses of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or `eval`. Directions links construct zero-API Google Maps search URLs (`https://www.google.com/maps/search/?api=1&query=...`) from verified venue names and street addresses, avoiding paid map SDKs and external tracking scripts. All assets load via relative `./` paths so standalone static deployments match `/demos/conway/` identically.

## Economics, Risk Posture, and Governance

Because Explore Conway ships as pure static files with zero backend servers, databases, or paid external APIs, incremental runtime cost remains 0 USD per month at any visitor volume under the site maintainer's static host.

Key operational risks are mitigated by architecture and automated verification. Venue staleness—hours, phone numbers, or ratings shifting over time—is addressed through explicit UI verification-date disclosures and a single structured dataset that the maintainer can audit and update cleanly. Untrusted note text and crafted JSON backup files are neutralized by the 64 KB pre-parse byte cap, strict allow-list validation, prototype-pollution guards, and zero-`innerHTML` DOM construction. Subpath breakage between `/demos/conway/` and standalone roots is prevented by relative `./` paths verified by automated contract tests, while offline deterministic tests cover Catalog, Planner, Storage, and UI invariants without needing a live browser or network.

## Open Items

All specification requirements, limits, constraints, and owner decisions are currently resolved, with zero open items pending owner confirmation.
