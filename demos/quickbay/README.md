# QuickBay Auto Service

A self-contained, zero-dependency Operate-mode administrative scheduling workstation for a **3-bay oil change and express auto maintenance shop**, built end-to-end from plain-Markdown specifications using the [Riftspec Agent Framework](https://riftspec.com/).

## Features

- **3-Bay Live Board (`src/catalog.mjs`, `src/scheduler.mjs`, `src/app.mjs`):** Side-by-side operational floor view across **Bay 1 (Express Oil — Marcus Reid)**, **Bay 2 (Full Synthetic & Filter — Elena Vance)**, and **Bay 3 (Multi-Point & Fluids — Devon Brooks)** with 1-click stage progression (`Check In` → `Move to Bay` → `Mark Ready` → `Complete`) and strict single-vehicle-in-bay occupancy enforcement.
- **Conflict-Aware Booking & Next Open Slot (`src/scheduler.mjs`):** Native `<dialog>` New/Edit Appointment form enforcing operating hours (`08:00–17:30`, 15-minute increments), half-open `[startMin, endMin)` overlap detection, live conflict banners naming colliding vehicles, and 1-click **Use Next Open Slot** resolution.
- **KPI Summary & Schedule Queue:** Live `tabular-nums` daily KPI strip (Day's Appointments, Active Bays, Ready for Pickup, Completed / Projected Revenue, and Next Open Slot shortcut), paired with a date-scoped, searchable, filterable Schedule Queue rendered as a semantic `<table>` on desktop (`>= 768px`) and touch-friendly cards on mobile (`< 768px`).
- **Customer & Vehicle History Drawer:** Native slide-over `<dialog>` displaying sanitized clickable `tel:` links, vehicles, visit stats, chronological service history, and a 1-click **Book Return Visit** button pre-filled with the earliest open slot.
- **Local-First Persistence & Atomic Backups (`src/storage.mjs`):** Versioned browser storage under `localStorage["quickbay-admin:v1"]` (with read-only fallback to `riftspec-v3-theme`), prototype-pollution-safe JSON export/import (64 KB UTF-8 cap, pre-checked before `FileReader`), private-mode memory fallback, and native `<dialog>` confirmed sample-day reset.
- **Obsidian Dark & Light Theme (`theme.css` + `styles.css`):** Anti-FOUC Obsidian Dark default with instant toggle to crisp Obsidian Light, verified across **106/106 WCAG 2.1 AA + 1.4.11** contrast pairs, zero `innerHTML` XSS sinks, zero external CDN pulls, and a built-in static 3-layer blueprint explorer at `./blueprints.html`.

## Riftspec Blueprints

This demo is governed by its 3-layer Riftspec Blueprint stack in `./docs/blueprints/` (also browseable interactively in [`./blueprints.html`](./blueprints.html)):

- [`rsb-vision.md`](./docs/blueprints/rsb-vision.md) — Layer 1 Vision, goals, limits, and owner decisions
- [`rsb-structure.md`](./docs/blueprints/rsb-structure.md) — Layer 2 4-part architecture (`Catalog`, `Scheduler`, `Storage`, `UI`)
- [`rsb-detail-catalog.md`](./docs/blueprints/rsb-detail-catalog.md) — Layer 3 Bays, 5 service packages, operating hours & sample-day seed
- [`rsb-detail-scheduler.md`](./docs/blueprints/rsb-detail-scheduler.md) — Layer 3 Conflict detection, 7-status lifecycle, KPIs & return-visit drafts
- [`rsb-detail-storage.md`](./docs/blueprints/rsb-detail-storage.md) — Layer 3 Local persistence, recovery & 64 KB backup validation
- [`rsb-detail-ui.md`](./docs/blueprints/rsb-detail-ui.md) — Layer 3 Operate-mode shell, XSS-safe DOM rendering & Obsidian accessibility

## Running Locally & Verification

Serve `demos/quickbay/` from any static HTTP server (or from the parent site root at `/demos/quickbay/`):

```bash
python3 -m http.server 8080 --directory demos/quickbay
```

Run the deterministic verification gate (requires Node.js 20+):

```bash
node demos/quickbay/gate.mjs
```

The gate checks ES module syntax, all 4 `node --test` suites (`catalog`, `scheduler`, `storage`, `ui-contract`), sample shop schedule invariants, static XSS/CDN/subpath/personal-path hygiene, strict Riftspec Blueprint linting, and 106/106 WCAG 2.1 AA + 1.4.11 Obsidian theme contrast pairs.
