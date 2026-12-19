# Explore Conway

Status: Approved

## Layer 2: Structure

Scope: the whole Explore Conway application, divided into four parts with the seams between them and with the outside.

### 1. Parts

1. Catalog (part): owns the verified Conway business listing dataset, CVB category and broad picker-group metadata, quality-floor validation, and multi-criteria directory filtering.
2. Planner (part): runs the random category picker across broad groups and individual CVB categories with optional price filtering, anti-repeat exclusion, visited-fallback handling, and injectable randomness.
3. Storage (part): owns browser-local persistence, versioned schema validation with legacy-field tolerance, defensive recovery from corrupted or unavailable storage, validated backup export and import, and confirmed reset of personal state.
4. UI (part): renders the responsive daylight Obsidian Light interface (with a scoped dark scenic hero) safely without markup injection, displays full business listing cards with clickable phone, website, and directions links, coordinates user actions across the other parts, and presents operational disclaimers and showcase navigation.

### 2. Standing

1. Catalog: rsb-detail-catalog.md
2. Planner: rsb-detail-planner.md
3. Storage: rsb-detail-storage.md
4. UI: rsb-detail-ui.md

### 3. Seams between parts

1. UI to Catalog: directory filter criteria and visited venue identifiers cross from UI, and matching verified business listings, CVB category and picker-group metadata, and dataset verification metadata cross back. UI initiates on page load and whenever the explorer changes a search or filter control.
2. UI to Planner: random category picker requests (broad group or specific CVB category selection, optional price tier, skip-visited flag, visited venue identifiers, immediately shown venue identifier) cross from UI, and a single matching business listing with candidate count and any visited-fallback notice crosses back. UI initiates when the explorer triggers or re-spins the random category picker.
3. Planner to Catalog: venue eligibility and category/group metadata queries cross from Planner, and the validated venue collection plus category and broad picker-group definitions cross back so Planner recommends only verified venues. Planner initiates on each random pick request.
4. UI to Storage: personal state reads, mutations (favorite toggle, visited toggle, short venue note update, theme preference change), backup export/import requests, and confirmed reset requests cross from UI, and validated personal state or structured import/export/reset outcomes cross back. UI initiates on page load and on every personal-state action.
5. Storage to Catalog: reference validation requests cross from Storage, and the valid set of venue identifiers crosses back so Storage accepts only recognized venue references and cleanly prunes unknown entries during load or import. Storage initiates when sanitizing stored or imported personal state.

### 4. Seams with the outside

1. The explorer to UI: search queries, directory filter selections, random category picker selections and spins, favorite/visited/note edits, backup files, and reset confirmations cross into UI, and rendered business listing cards (with contact info, hours, ratings, and directions links), spotlight picks, notices, and downloadable backups cross back. The explorer initiates through the visitor's browser.
2. The showcase visitor to UI: navigation and demo-inspection interactions cross into UI, and the live interface plus links back to the host site and blueprint/review artifacts cross back. The showcase visitor initiates through the visitor's browser.
3. UI to the visitor's browser: theme attributes, system color-scheme and reduced-motion queries, accessible DOM updates, focus management, confirmation dialog actions, validated `tel:` and `https://` outbound links (websites and map directions), and local file download/upload triggers cross between UI and the browser runtime. UI initiates on startup and on every user interaction.
4. Storage to the visitor's browser: serialized personal state writes, reads, and removals cross between Storage and browser-local storage. Storage initiates on startup and after each state mutation, import, or confirmed reset.
5. The static web host to UI: static HTML, stylesheets, scripts, local venue images, and bundled venue data cross from the static host to the visitor's browser using relative paths so the guide runs identically under a subpath or standalone root. The visitor's browser initiates on page load.
6. The site maintainer to Catalog: verified business listing records and verification date updates sourced from primary local destination sources cross into Catalog during scheduled data upkeep. The site maintainer initiates when refreshing the static dataset.

### 5. Shared things

1. Canonical venue identifier set and four-star verified business listing record shape (name, rating, ratingSource, price, category, area, address, phone, hours, website, summary, familyFriendly, image), established by Catalog, relied on by Planner, Storage, and UI so every part refers to the same 32 verified venues.
2. Seven CVB category identifiers and four broad picker-group identifiers (`food`, `things-to-do`, `family`, `any`), established by Catalog, relied on by Planner and UI so filter options, picker controls, and badges stay identical everywhere.
3. Personal state snapshot shape (`favorites`, `visited`, `notes`, and `theme`), established by Storage, relied on by UI for rendering and mutations, with visited venue identifiers forwarded by UI to Catalog and Planner.

### 6. Scenario paths

1. Realizes vision-3.1. Given the explorer wants to browse verified Conway businesses and places, when they search by text or filter by category, price tier, minimum rating, family suitability, or unvisited status, then UI reads visited identifiers from Storage, requests filtered results from Catalog, and renders matching verified business listing cards with name, rating, price, area, address, operating hours, contact phone, website, and directions link.
2. Realizes vision-3.2. Given the explorer wants an instant random pick without scrolling the full list, when they choose a broad category group or specific CVB category with optional price and skip-visited filters and trigger the random picker, then UI passes the selection, price filter, skip-visited flag, Storage's visited identifiers, and immediately shown venue identifier to Planner, Planner selects a matching non-repeating venue from Catalog (noting any visited fallback), and UI renders the full spotlight business listing card and any notice.
3. Realizes vision-3.3. Given the explorer wants to track places they like or have already visited, when they mark a venue as a favorite, toggle visited status, or write a short personal note, then UI sends the update to Storage, Storage validates and persists it to browser-local storage, and UI immediately refreshes card indicators and any active unvisited filters via Catalog.
4. Realizes vision-3.4. Given the explorer wants to back up, move, or clear their saved personal state, when they export a backup file, import a previously saved file, or confirm a reset, then UI triggers Storage's export serializer, strict allow-list import validator (checked against Catalog), or confirmation-gated reset, and UI delivers the download, updates the view safely, or reports validation errors cleanly.
5. Realizes vision-3.5. Given a showcase visitor or explorer opens the guide on mobile or desktop, when they navigate by touch, pointer, or keyboard or inspect the demo links, then UI loads relative static assets from the static web host, renders the daylight Obsidian Light layout with a scoped dark scenic hero, maintains responsive accessible DOM rendering, and presents links back to `riftspec.com` and the governing blueprint artifacts.

### 7. Costs

None.

### 8. Risks

1. Given UI coordinates Catalog, Planner, and Storage directly, when business rules for filtering, random category selection, or backup sanitization leak into UI, then core logic becomes coupled to browser DOM state and cannot be verified deterministically offline. Severity: Medium. Answered by structure-11.1, structure-11.2, and structure-11.3.
2. Given Storage persists personal references to venue identifiers while Catalog is refreshed over time, when a venue closes and is removed in a future update or when a returning visitor holds legacy storage fields, then stale identifiers or removed schema fields could break loading. Severity: Low. Answered by structure-3.5 and structure-11.3.

### 9. Open Concerns

None.

### 10. Assumptions

1. All four parts run synchronously inside the browser once static venue data loads, with no live API round-trips required between parts. Basis: 32 verified business listing records are small enough to bundle statically alongside the application. If wrong: UI and Catalog would need asynchronous pagination and error retry states.
2. UI forwards visited venue identifiers from Storage to Catalog and Planner rather than coupling Catalog or Planner directly to browser storage. Basis: keeps Catalog and Planner pure and deterministic across offline Node tests and browser sessions. If wrong: Catalog and Planner would require injected storage adapters.

### 11. Decisions

1. Separate Catalog, Planner, and Storage as pure, DOM-free parts apart from UI. Reason: satisfies deterministic offline testability (vision-6.7) and isolates business invariants and input sanitization from rendering code.
2. Keep the random category picker inside Planner as a dedicated pure decision part rather than merging it into Catalog or UI. Reason: isolates broad-group and CVB-category pool resolution, visited-fallback notices, anti-repeat logic, and deterministic RNG injection from directory filtering and DOM rendering.
3. Concentrate all browser persistence, defensive JSON recovery, legacy-field tolerance, and strict allow-list backup validation inside Storage with a reference-check seam to Catalog. Reason: gives untrusted input, backward-compatibility migration, and storage failures one auditable boundary.

## View: Lifecycle

Scope: how Explore Conway is published, kept accurate over time, and backed up or cleared by visitors.

1. Given the static application passes all blueprint, unit, and accessibility checks, when the site maintainer deploys it to `/demos/conway/` on `riftspec.com` or any standalone static host, then every stylesheet, script, image, and local artifact link resolves via relative paths with zero backend services (vision-6.2, structure-4.5).
2. Given Conway businesses change operating status, hours, contact info, or ratings over time, when the site maintainer audits primary local destination sources and updates Catalog, then the verification date updates, any venue dropping below 4.0 stars or closing is removed, and Storage cleanly prunes retired identifiers from existing visitor state (vision-6.1, structure-3.5, structure-4.6).
3. Given an explorer switches devices or wants to clear their history, when they export a backup, import it on another browser, or confirm a full reset through UI and Storage, then their personal state transfers safely under strict validation or is cleared completely from browser-local storage (vision-3.4, structure-6.4).
