# Product Marketing Context — Riftspec

Last updated: 2026-12-22

## Product & Category
- **Product:** Riftspec Agent Framework (`v0.8.2`, MIT) + standalone Riftspec Blueprints (`v0.6.0`, MIT).
- **Category:** Spec-led governance and verification framework for CLI AI coding agents (plain Markdown skills + zero-dependency Node.js verification scripts; no daemon, no API proxy, no IDE lock-in).
- **Primary conversion goal (`riftspec.com`):** Earn trust quickly so developers visit `https://github.com/TylerJPresley/riftspec-agent-framework` (star/inspect/clone) or copy and run the 2-minute install (`git clone` + `node scripts/distribute.mjs`).
- **Secondary conversion goal:** Standalone Blueprints adoption (`https://github.com/TylerJPresley/riftspec-blueprints`) and inspecting the live zero-hand-coded demos (`/demos/conway/`, `/demos/quickbay/`, and `/demos/quickbay/bakeoff.html`).

## Target Audience (ICP)
1. **Primary — Local-model & multi-harness developers:** Engineers running local models (`Pi`, `OpenCode`, `Qwen Code`) or switching across cloud CLIs (`Claude Code`, `Kiro`, `Codex`, `Gemini`) who want consistent spec-first discipline without bloated prompt files starving smaller context windows.
2. **Secondary — Technical leads & teams on cloud agents:** Developers tired of Day-14/Day-30 drift, agents silently modifying tests to pass, or specs rotting after the first pivot.

## Core Positioning & Differentiators
- **Cloud Baseline to Local Workhorse (Same Spec, Same Direction):** Switching CLI harnesses, handing a repo to a local model, or dropping from high effort to low makes unguided agents invent "better ideas" and rewrite established architecture. Repo-resident 3-layer specs, limits, and local check scripts let teams establish the design baseline in the cloud (where fast turnaround and browser tooling shine), then let a local model (even a headless, text-only machine) run implementation, test hardening, and day-2 maintenance without freelanced rewrites.
- **3-Ring Progressive Context:** Always-on Ring 1 rules stay compact (`~3.4k tokens`); specialist roles (Ring 2) and deep domain playbooks/scripts (Ring 3) load on demand.
- **Living 3-Layer Specs (Blueprints):** Vision, Structure, and Detail in plain Markdown beside code; `Not supplied:` halts silent guessing; `--impact` traces edits mechanically; `PUBLISH` produces Word/Google Docs-ready prose.
- **Deterministic Gates + Blind Cold Review:** Zero-dependency Node.js scripts (`gate.mjs`, `verify-plan.mjs`, `test-diff.mjs`, `audit.mjs`, `push.mjs`) pair with a fresh-context `riftspec-reviewer` that reads only spec, plan, and `git diff`—never the builder's thread.
- **Non-invasive & Removable:** Plain Markdown + `.mjs` scripts distributed via `node scripts/distribute.mjs` with a tracked manifest for clean uninstall.

## Comparison Shelf
- **vs. Plain `AGENTS.md` / `CLAUDE.md`:** Single flat prompt files bloat context every turn and rely on self-grading; Riftspec splits context into 3 rings and enforces scope/tests via local scripts and cold review.
- **vs. IDE-locked rule sets (Cursor/Windsurf):** Tied to one editor; Riftspec compiles one canonical source to 7 CLI harnesses (`Kiro`, `Pi`, `Claude Code`, `Qwen Code`, `OpenCode`, `Gemini`, `Codex`).
- **vs. Spec-Kit / BMAD / heavy PRD workflows:** Linear static PRDs rot on pivots; Riftspec Blueprints enforce inward-only citations, `Not supplied:` halts, `--impact` cascades, and 5 proportional triage lanes (`Spike`, `Small Work`, `Quick Change`, `Planned Work`, `Hotfix / Rollback`).
- **vs. Agent runtime SDKs / daemons / MCP proxies:** Require running services or wrapping API calls; Riftspec uses zero runtime daemons, zero API proxies, and zero `npm` runtime dependencies.

## Verified Proof Points (Source of Truth)
- **Framework version:** `v0.8.2` · **Embedded Blueprints:** `v0.6.0` · **License:** MIT (0 USD).
- **Supported harnesses (7):** Kiro, Pi, Claude Code, Qwen Code, OpenCode, Gemini, Codex.
- **5 Triage Lanes:** Spike, Small Work, Quick Change, Planned Work, Hotfix / Rollback.
- **Live zero-hand-coded demos:** Explore Conway (`/demos/conway/`, Persuade mode, Obsidian `106/106` WCAG pairs, 32 verified spots, 6 blueprints + published spec), QuickBay Auto Service (`/demos/quickbay/`, Operate mode, Light-Only Cool Grey & Moss `53/53` WCAG pairs, 3-bay oil-change admin, 6 blueprints + published spec), and the QuickBay 4-Harness Bake-Off (`/demos/quickbay/bakeoff.html`: AGY, Kiro, Codex, and local Qwen on DGX Spark; `4/4` Track A builds `6/6 PASS` converging on one Light Cool Grey & Moss outcome with `53/53` light WCAG AA, `112/112` unit tests on local Qwen, `475s` on Codex, zero hand-edits, plus `4/4` Track B blind Reverse Extract with `481/481` verified `file:line` citations and `0` hallucinations).
- **Contrast verification:** 106/106 WCAG 2.1 AA + 1.4.11 contrast pairs across Riftspec's Obsidian Dark & Light default (plus 53/53 light-mode WCAG 2.1 AA + 1.4.11 on QuickBay's Cool Grey & Moss Light-Only theme).
- **Repo test counts:** `297` unit tests and `10` public E2E suites (`9` offline, `1` online) — always read fresh from `node gate.mjs` (never hardcode stale numbers).

## Voice & Copy Rules
- Direct, technical, developer-to-developer—no hype, no SaaS buzzwords ("elevate", "seamless", "unlock", "robust").
- State concrete artifacts and actions (`Install in 2 min`, `View on GitHub`, plain Markdown + local scripts).
- Keep claims verifiable against the repository.
