# Product Marketing Context — Riftspec

Last updated: 2026-12-19

## Product & Category
- **Product:** Riftspec Agent Framework (`v0.8.0`, MIT) + standalone Riftspec Blueprints (`v0.6.0`, MIT).
- **Category:** Spec-led governance and verification framework for CLI AI coding agents (plain Markdown skills + zero-dependency Node.js verification scripts; no daemon, no API proxy, no IDE lock-in).
- **Primary conversion goal (`riftspec.com`):** Earn trust quickly so developers visit `https://github.com/TylerJPresley/riftspec-agent-framework` (star/inspect/clone) or copy and run the 2-minute install (`git clone` + `node scripts/distribute.mjs`).
- **Secondary conversion goal:** Standalone Blueprints adoption (`https://github.com/TylerJPresley/riftspec-blueprints`) and inspecting the live zero-hand-coded demos (`/demos/conway/`, `/demos/quickbay/`).

## Target Audience (ICP)
1. **Primary — Local-model & multi-harness developers:** Engineers running local models (`Pi`, `OpenCode`, `Qwen Code`) or switching across cloud CLIs (`Claude Code`, `Kiro`, `Codex`, `Gemini`) who want consistent spec-first discipline without bloated prompt files starving smaller context windows.
2. **Secondary — Technical leads & teams on cloud agents:** Developers tired of Day-14/Day-30 drift, agents silently modifying tests to pass, or specs rotting after the first pivot.

## Core Positioning & Differentiators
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
- **Framework version:** `v0.8.0` · **Embedded Blueprints:** `v0.6.0` · **License:** MIT (0 USD).
- **Supported harnesses (7):** Kiro, Pi, Claude Code, Qwen Code, OpenCode, Gemini, Codex.
- **5 Triage Lanes:** Spike, Small Work, Quick Change, Planned Work, Hotfix / Rollback.
- **Live zero-hand-coded demos:** Explore Conway (`/demos/conway/`, Persuade mode, 32 verified spots, 6 blueprints + published spec) and QuickBay Auto Service (`/demos/quickbay/`, Operate mode, 3-bay oil-change admin, 6 blueprints + published spec).
- **Contrast verification:** 106/106 WCAG 2.1 AA + 1.4.11 contrast pairs across Obsidian Dark & Light.
- **Repo test counts:** Always read fresh from `node gate.mjs` (never hardcode stale numbers).

## Voice & Copy Rules
- Direct, technical, developer-to-developer—no hype, no SaaS buzzwords ("elevate", "seamless", "unlock", "robust").
- State concrete artifacts and actions (`Install in 2 min`, `View on GitHub`, plain Markdown + local scripts).
- Keep claims verifiable against the repository.
