# Explore Conway

Status: Approved

## Layer 3: Detail

Scope: UI part only, covering the daylight Obsidian Light web interface (with scoped dark scenic hero), rich business listing cards, random category picker, XSS-safe DOM rendering, accessibility, responsive layout, subpath portability, and showcase navigation.

### UI (part)

#### 1. Responsibility

Renders the responsive daylight Obsidian Light Explore Conway interface (with a scoped dark scenic hero) using strictly XSS-safe DOM APIs, presents rich verified business listing cards (with structured Day | Time operating hours, local Today highlight, contact phone, verified menu and website links, and zero-API directions links), drives the random category picker and directory filters across Catalog, Planner, and Storage, enforces keyboard, focus, ARIA, and reduced-motion accessibility, and presents operational disclaimers alongside showcase links back to `riftspec.com` and the governing blueprint and review artifacts.

#### 2. Concepts and states

1. **Workspace sections:** three clearly landmarked primary sections on a cohesive single-page experience—Showcase & Hero Header, Random Category Picker ("Pick for Me"), and Browse & Filter Business Directory—plus a Personal Data & Backup panel (export, import, confirmed reset) and Transparency Footer.
2. **Daylight Obsidian theme:** `"obsidian-light"` locked directly on `<html data-theme="obsidian-light">` (`colorScheme = "light"`, `<meta name="theme-color" content="#ffffff">`) with alternating white (`#ffffff`) and cool-slate (`#f1f5f9`) sections and a glacier-sky (`#e5f1fc`) footer, paired with `data-theme="obsidian-dark"` scoped strictly onto the scenic hero `<section>`.
3. **Live status region:** a visually hidden `aria-live="polite"` announcer (`#live-announcer`) reporting directory filter counts, random category pick results, visited-fallback notices, backup import/export outcomes, and reset confirmations.
4. **Reset confirmation dialog:** native HTML `<dialog>` element gating destructive data reset with Cancel focused initially, Escape-key dismissal, explicit Confirm action, and focus return to the trigger button on close.
5. **Business listing card representation:** displays a 16:9 local WebP media header (`<figure class="venue-media">` with `800×450` lazy-decoded `<img>`, subtle `"Photo · Conway, AR"` corner pill and CC BY-SA `<figcaption>` attribution link exclusively for `kind === "photo"` venues, and clean unbadged artwork for `kind === "illustration"` venues), business `name`, CVB category badge, star rating (`4.X★`) with `ratingSource` attribution, `price` badge, `familyFriendly` badge when applicable, concise `summary`, structured business details (a full-width Day | Time `<ul class="hours-list">` parsed via `parseHoursSchedule` with right-aligned `tabular-nums` times, distinct `Closed` styling, muted seasonal/showtime footnotes, and a local day-of-week `Today` highlight; `area` including `~12 mi SE of Downtown Conway` disclosure on `fiocchi-shooting-sports-complex`, street `address`, clickable `tel:` phone link when `phone` is non-empty; and a tactile `.venue-links-bar` surfacing a highlighted `Menu ↗` link whenever `menuUrl` is a valid `https://` URL alongside `Website ↗` and zero-API Google Maps `Directions ↗`), Favorite toggle (`aria-pressed`), Visited ("Been There") toggle (`aria-pressed`), and personal note editor (280-character limit with remaining/current character count).

#### 3. Seams

1. The explorer to UI, offers and needs: semantic interactive controls for searching, directory filtering, selecting broad groups or individual CVB categories in the random picker, spinning for picks, calling/visiting/getting directions to businesses, marking favorites/visited/notes, exporting/importing JSON backups, and confirming reset.
2. The showcase visitor to UI, offers: a showcase banner and transparency footer linking back to `riftspec.com` and exposing direct links to the governing blueprint stack and verification/review artifacts.
3. UI to Catalog, needs: `filterVenues`, `getCategories`, `getPickerGroups`, `getCatalogMeta`, and `getVenueById`.
4. UI to Planner, needs: `pickRandomVenue` and `getPickerOptions` results including candidate counts and visited-fallback notices.
5. UI to Storage, needs: `loadState`, `saveState`, `toggleFavorite`, `toggleVisited`, `setVenueNote`, `setThemePreference`, `exportStateJson`, `importStateJson`, and `resetState`.
6. UI to the visitor's browser, offers and needs: DOM Level 4 APIs (`document.createElement`, `textContent`, `replaceChildren`, `<dialog>`, `matchMedia`, `Blob`, `URL.createObjectURL`, `FileReader`) per WHATWG HTML and DOM Living Standards (accessed 2026-12-18), plus standard `tel:` and `https://` link navigation.
7. The static web host to UI, needs: `index.html`, `./theme.css`, `./styles.css`, `./data/venues.json`, `./assets/images/*.webp`, and `./src/*.mjs` served via relative `./` paths so the app runs identically at `/demos/conway/` on `riftspec.com` and at `/` on any standalone static server.

#### 4. Rules

1. Realizes vision-3.5. Given a showcase visitor or explorer opens the guide on mobile or desktop, when they navigate by touch, pointer, or keyboard or inspect the demo links, then UI renders the daylight Obsidian Light palette (with scoped dark scenic hero) meeting WCAG 2.1 AA and 1.4.11 contrast, maintains full keyboard navigation and visible focus rings, avoids horizontal overflow from 320px to 1440px, honors `prefers-reduced-motion`, and provides working links back to `riftspec.com` and the governing blueprint and review artifacts.
2. Zero `innerHTML` / XSS-safe DOM rendering and link validation: every dynamic UI element (business cards, random pick spotlight, user notes, notices, and badges) is built exclusively using `document.createElement`, `textContent`, `setAttribute`, and `replaceChildren`; UI must never use `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or inline `javascript:` handlers. Menu and website links render only when `menuUrl` or `website` starts with `https://` and always set `target="_blank"` and `rel="noopener noreferrer"`; phone links render only when `phone` is non-empty and sanitize `href` to `tel:` followed by dialable digits (and optional leading `+`); directions links construct `https://www.google.com/maps/search/?api=1&query=` + `encodeURIComponent(venue.name + ", " + venue.address)` with `target="_blank"` and `rel="noopener noreferrer"`.
3. Daylight light-mode lock without theme toggle: `index.html` locks `data-theme="obsidian-light"` and `<meta name="theme-color" content="#ffffff">` before first paint with zero theme toggle button in the header, while `<section class="hero-section hero-stage" data-theme="obsidian-dark">` scopes dark tokens strictly to the golden-hour scenic hero.
4. Dataset transparency and caveats: UI displays `lastVerified` (`2026-12-18`), the disclaimer that hours, schedules, contact info, and ratings can change, per-venue structured Day | Time operating `hours` lists with day-of-week closures, local `Today` highlight, and seasonal/showtime footnotes, and explicit Lake Conway / Mayflower (~12 mi SE) distance transparency on Fiocchi Shooting Sports Complex.
5. Filter, note, and status synchronization: changing any directory filter re-queries Catalog and updates the visible result count (e.g., `"Showing X of 32 verified venues"`); toggling Favorite or Visited updates Storage and immediately refreshes active card states (across both the directory and spotlight pick) and any active unvisited filters without trapping or losing focus unexpectedly; saving a venue note updates Storage cleanly and shows brief confirmation without re-rendering away user focus.
6. Random Category Picker clarity: the picker panel presents quick-select controls for the 4 broad groups (**Food & Drink**, **Stuff to Do**, **Family Fun**, **Surprise Me (All)**) plus a selector for all 7 individual CVB categories, paired with optional `price` (`Any`, `Free`, `$`, `$$`, `$$$`), a `skipVisited` toggle, and a primary spin button; triggering a pick calls Planner's `pickRandomVenue` with `lastVenueId` for anti-repeat and renders the selected business's full listing card (or clear empty/visited-fallback notice) in the spotlight area while announcing the pick and any fallback notice via `#live-announcer`.
7. Confirmed reset dialog flow: clicking "Reset My Data" opens the native `<dialog>` explaining what will be cleared, focuses Cancel by default, allows dismissal with Escape or Cancel without modifying Storage, and calls `resetState({ confirmed: true })` only on explicit Confirm, then re-renders defaults, restores focus to the trigger button, and announces the reset.
8. Backup export and import feedback: clicking "Export JSON Backup" downloads `explore-conway-backup-YYYY-MM-DD.json` via `Blob` and `URL.createObjectURL`; selecting a JSON file validates through Storage `importStateJson`, applying and re-rendering on `{ ok: true }` (displaying any pruning warnings) or showing the safe error message on `{ ok: false }` while leaving existing state intact.
9. Empty-filter recovery: when active directory filters match 0 venues, UI displays a clear empty state message with a one-click "Clear Filters" button that resets all filter controls to defaults.
10. Subpath and standalone link safety: every internal demo asset (`./theme.css`, `./styles.css`, `./src/app.mjs`, `./assets/images/*.webp`, `./docs/blueprints/rsb-vision.md`, `./README.md`) uses relative `./` paths; the showcase banner provides a clean link back to `riftspec.com` (`https://riftspec.com/` or relative host link when served under `/demos/conway/`) plus transparent links to the demo's Riftspec Blueprint files and verification/review summary.
11. Hybrid local WebP media headers: both directory business cards and the Random Category Picker spotlight card render a crisp 16:9 `<figure class="venue-media">` (`aspect-ratio: 16 / 9`, `object-fit: cover`, `width="800"`, `height="450"`, `loading="lazy"`, `decoding="async"`) strictly via `document.createElement` after validating `image.src` against `./assets/images/<name>.webp`; real venue photos (`kind === "photo"`) show a high-contrast `"Photo · Conway, AR"` corner pill and a muted `<figcaption>` credit link (`target="_blank" rel="noopener noreferrer"`), while category editorial illustrations (`kind === "illustration"`) render cleanly with zero overlay badges.
12. Bold scenic destination hero stage: the opening hero renders full-bleed local artwork (`./assets/images/hero-conway.webp`, `1600×900`, `fetchpriority="high"`, `decoding="async"`) under a directional dark scrim that guarantees high foreground contrast across both `obsidian-dark` and `obsidian-light`, paired with an amber eyebrow pill, oversized display `<h1>` (`clamp(2.65rem, 6.2vw, 4.5rem)`), concise single-sentence lead, primary amber + frosted-glass secondary CTAs, and a single-row frosted glass highlights and verification strip.

#### 5. Inside

1. Theme guard (piece), locking `obsidian-light` on the document root so the visitor guide always renders in daylight light mode with the scoped dark scenic hero.
2. Showcase header & navigation (piece), rendering the skip-to-main link, Explore Conway branding, section jump links, and `riftspec.com` + blueprint/review transparency links.
3. Random Category Picker panel (piece), rendering the 4 broad group options, 7 individual CVB category options, optional price and skip-visited controls, spin trigger, fallback notice callout, and spotlight business listing card.
4. Business directory panel (piece), rendering search, CVB category filter (including broad group and 7 categories), price tier, minimum rating (`4.0+`, `4.5+`, `4.8+`), family-friendly toggle, hide-visited toggle, result count, empty state, and rich business listing cards.
5. Data management & dialog panel (piece), rendering personal stats, JSON export, validated JSON import, storage health notices, and the confirmed reset `<dialog>`.

#### 6. Limits

1. Zero occurrences of `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, or `eval` across all UI JavaScript files (Layer 1, vision-6.4).
2. All foreground/background text and UI control borders use the verified Obsidian dark and light token palette meeting WCAG 2.1 AA (`>= 4.5:1` normal text, `>= 3:1` large text) and 1.4.11 (`>= 3:1` interactive boundaries and focus indicators) (Layer 1, vision-6.5).
3. Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`) across viewports from `320px` through `1440px` (Layer 1, vision-6.5).
4. All interactive controls provide a visible `2px` `:focus-visible` outline (`var(--color-primary)`, `2px` offset) and minimum `44px` touch target height on mobile viewports (Layer 1, vision-6.5).
5. When `prefers-reduced-motion: reduce` is active, transitions and animations are disabled cleanly with zero motion traps (Layer 1, vision-6.5).
6. Zero hardcoded root-only `/assets/` dependencies, paid map SDKs, or external image URLs are required to style or run the demo; all local stylesheets, scripts, data, and `.webp` venue images load via relative `./` paths (Layer 1, vision-6.2).

#### 7. Construction

1. Create a self-contained `./theme.css` embedding `riftspec.com`'s verified Obsidian CSS custom properties for `:root:not([data-theme]), [data-theme="obsidian-dark"]` (used by the scoped dark scenic hero) and `[data-theme="obsidian-light"]` (`--color-base-100: #ffffff`, `--color-base-200: #f1f5f9`, `--color-base-300: #dce4ef`, `--color-base-content: #0f172a`, `--color-primary: #075985`, `--color-primary-content: #ffffff`, `--color-secondary: #8a3a0b`, `--color-accent: #0d6b63`, `--color-success: #065f46`, `--color-warning: #8a3a0b`, `--color-error: #b91c1c`, `--ui-action-bg: #e5f1fc`, `--ui-text-muted: #3d4d63`, `--ui-text-faint: #46556b`, `--ui-control-border: #697b93`, `--ui-divider: rgba(15, 23, 42, 0.12)`), plus `@media (prefers-color-scheme: light)`, paired with `./styles.css` for alternating white and cool-grey section bands, responsive layouts, `:focus-visible`, `44px` mobile touch targets, `@media (prefers-reduced-motion: reduce)`, and `@media (forced-colors: active)` rules. Reason: guarantees WCAG 2.1 AA + 1.4.11 Obsidian parity both at `/demos/conway/` on `riftspec.com` and on any standalone static server (detail.ui-6.2, detail.ui-6.5, detail.ui-6.6).
2. Implement UI using zero-dependency vanilla ES modules (`./src/app.mjs` controller containing an internal `el()` DOM helper wrapping `document.createElement` + `textContent` + safe attributes, plus a shared business listing card builder reused by both the directory grid and the Random Category Picker spotlight) loaded via `<script type="module" src="./src/app.mjs"></script>` in `./index.html`. Reason: enforces zero `innerHTML` by construction (detail.ui-6.1), keeps card display consistent across picker and directory, keeps load times fast (vision-6.6), and needs no bundler (vision-6.2).
3. Include a skip link (`<a href="#main" class="skip-link">Skip to main content</a>`), semantic landmarks (`<header>`, `<nav>`, `<main id="main">`, `<footer>`), and `#live-announcer` (`aria-live="polite" aria-atomic="true"`), and wire showcase links in the banner and footer to `https://riftspec.com/` (plus `./docs/blueprints/rsb-vision.md` and the demo's verification/review artifact links). Reason: satisfies keyboard/screen-reader accessibility (detail.ui-6.4) and showcase transparency (vision-3.5).

#### 8. Costs

None.

#### 9. Risks

1. Given explorer notes or imported JSON strings contain HTML angle brackets or script payloads, when rendered onto the page, then any `innerHTML` template string would introduce stored or self-XSS. Severity: High. Answered by detail.ui-4.2, detail.ui-6.1, and detail.ui-7.2.
2. Given the demo runs both at `/demos/conway/` on `riftspec.com` and at `/` on standalone static servers, when a developer links `/assets/styles.css` or root-anchored JS paths, then standalone deployments render unstyled or fail to execute. Severity: Medium. Answered by detail.ui-4.10, detail.ui-6.6, and detail.ui-7.1.
3. Given 32 rich business listing cards (with hours, addresses, phone numbers, website links, directions links, badges, and note editors) and the Random Category Picker controls contain dense metadata, when viewed at `320px` width, then unwrapped text or fixed-width toolbars could cause horizontal overflow. Severity: Medium. Answered by detail.ui-4.1 and detail.ui-6.3.

#### 10. Open Concerns

None.

#### 11. Assumptions

1. Visitors' browsers support native ES modules, CSS custom properties, CSS Grid/Flexbox, `tel:` links, and HTML `<dialog>`. Basis: standard baseline across modern mobile and desktop browsers. If wrong: a lightweight ARIA `role="dialog"` overlay fallback would replace `<dialog>`.

#### 12. Decisions

1. Embed the verified Obsidian dark and light CSS tokens directly in `./theme.css` (paired with `./styles.css`) rather than linking `/assets/styles.css` from the parent `riftspec.com` root. Reason: ensures zero broken styles on standalone static servers while matching `riftspec.com`'s verified Obsidian palette identically at `/demos/conway/`.
2. Use a small `el(tag, attrs, children)` DOM helper built solely on `document.createElement` and `textContent` rather than template literals or a frontend framework. Reason: structurally eliminates `innerHTML` XSS risks and keeps the demo dependency-free and immediately inspectable.
3. Build directions links using zero-API Google Maps search URLs (`https://www.google.com/maps/search/?api=1&query=...`) constructed from each venue's verified business name and street address rather than embedding a paid map SDK. Reason: delivers one-tap turn-by-turn directions on mobile and desktop with zero API keys, zero runtime cost, and zero external script tracking.
