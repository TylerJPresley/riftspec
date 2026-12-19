# Explore Conway

A self-contained, zero-dependency static destination guide for **Conway, Arkansas**, built end-to-end with the [Riftspec Agent Framework](https://riftspec.com/).

## Features

- **32 Verified 4.0★+ Open Businesses (`data/venues.json`):** Curated across 7 Conway CVB categories with structured Day | Time operating hours (right-aligned `tabular-nums`, distinct `Closed` styling, and local day-of-week `Today` highlight), street addresses, clickable `tel:` phone links, verified `https://` menu links on all 17 Food & Drink venues, validated `https://` website links, zero-API Google Maps directions links, star rating source attribution, and Lake Conway / Mayflower distance transparency.
- **Random Category Picker (`src/planner.mjs`):** Two-tier selection across 4 broad groups (**Food & Drink**, **Stuff to Do**, **Family Fun**, **Surprise Me (All)**) and all 7 specific Conway CVB categories—with optional price filtering, skip-visited fallback notices, anti-repeat logic, and focus-preserving **Pick Another** spins.
- **Browse 4.0★+ Directory (`src/catalog.mjs`):** Multi-criteria filtering (live search across name, area, address, hours, and phone; broad group and category chips; price tier; `4.0+`/`4.5+`/`4.8+` star floor; family-friendly only; hide visited) sorted deterministically by rating descending then A–Z.
- **Local-First Personal State (`src/storage.mjs`):** Favorites, visited tracking (synced live across Spotlight and Directory), 280-character personal venue notes, JSON backup export/import (64 KB cap, allow-list validation, prototype-pollution safe), and native `<dialog>` confirmed reset stored strictly in `localStorage["explore-conway:v1"]`.
- **Self-Contained Daylight Obsidian Theme (`theme.css` + `styles.css`):** Crisp light-mode visitor guide (`data-theme="obsidian-light"` with alternating white ↔ cool-grey sections and glacier-sky footer) paired with a scoped dark scenic golden-hour hero (`data-theme="obsidian-dark"`), verified across 106/106 WCAG 2.1 AA + 1.4.11 contrast pairs with zero external CDN pulls and relative `./` paths for both `/demos/conway/` and standalone static hosting.
- **Hybrid Local WebP Imagery (`assets/images/*.webp`):** 13 bundled `800×450` (16:9) local WebP assets—6 real Conway landmark photographs sourced from Wikimedia Commons under CC BY-SA licenses (with inline photo credits and full license attributions in [`../../THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)) paired with 7 cohesive editorial category illustrations for the remaining venues.

## Riftspec Blueprints

This demo is governed by its 3-layer Riftspec Blueprint stack in `./docs/blueprints/`:

- [`rsb-vision.md`](./docs/blueprints/rsb-vision.md) — Layer 1 Vision, goals, limits, and non-goals
- [`rsb-structure.md`](./docs/blueprints/rsb-structure.md) — Layer 2 4-part architecture (`Catalog`, `Planner`, `Storage`, `UI`)
- [`rsb-detail-catalog.md`](./docs/blueprints/rsb-detail-catalog.md) — Layer 3 Catalog schema, business details & filtering rules
- [`rsb-detail-planner.md`](./docs/blueprints/rsb-detail-planner.md) — Layer 3 Random Category Picker & anti-repeat/fallback rules
- [`rsb-detail-storage.md`](./docs/blueprints/rsb-detail-storage.md) — Layer 3 Local persistence, recovery & backup validation
- [`rsb-detail-ui.md`](./docs/blueprints/rsb-detail-ui.md) — Layer 3 XSS-safe DOM rendering, Obsidian tokens & accessibility

## Running Locally & Verification

Serve `demos/conway/` from any static HTTP server (or from the parent site root at `/demos/conway/`):

```bash
python3 -m http.server 8080 --directory demos/conway
```

Run the deterministic verification gate (requires Node.js 20+):

```bash
node demos/conway/gate.mjs
```

The gate checks ES module syntax, all `node --test` unit and UI contract suites, the 32-venue `>= 4.0★` dataset floor and business details (`hours`, `phone`, `website`, and 17/17 Food & Drink `menuUrl`s), local `./assets/images/*.webp` asset resolution (13 unique assets, 0 missing or external images), static XSS/CDN/subpath/personal-path hygiene, strict Riftspec Blueprint linting, and 106/106 WCAG 2.1 AA + 1.4.11 Obsidian theme contrast pairs.
