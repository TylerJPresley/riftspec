<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo-horizontal-light.svg" />
  <source media="(prefers-color-scheme: light)" srcset="brand/logo-horizontal-dark.svg" />
  <img alt="RIFTSPEC" src="brand/logo-horizontal-light.svg" height="48" />
</picture>

# Riftspec (`riftspec.com`)

Website and brand home for **Riftspec** (Public Beta) — a one-person open-source set of plain-Markdown specs, zero-dependency check scripts, and layered web design skills for spec-led agentic software development. Official brand guidelines, tokens, and vector logos live in [brand/BRAND.md](brand/BRAND.md).

## Projects

- **[Riftspec Blueprints](https://github.com/TylerJPresley/riftspec-blueprints)** (`v0.6.0`, [riftspec.com/blueprints/](https://riftspec.com/blueprints/)) — 3-layer specification standard (Vision, Structure, Detail) with brownfield `EXTRACT` workflow (`extract-inventory.mjs`, `extract-lint.mjs` across 17 checks, 4 lazy source playbooks for `docs`/`codebase`/`infra`/`conversations`, Owner Triage Queue), structured discovery (`### Verified Baseline`, 2–3 competing Layer 2 approaches, tagged `questions.md` separation of routine Layer 3 defaults), zero-dependency lint, mechanical `--impact` tracing, single-file `export` CLI, and prose-first `PUBLISH` workflow.
- **[Riftspec Agent Framework](https://github.com/TylerJPresley/riftspec-agent-framework)** (`v0.7.0`, [riftspec.com/agent-framework/](https://riftspec.com/agent-framework/)) — Harness-agnostic framework for AI coding agents with 3-ring progressive context (~3.4k-token Ring 1 capped under 5k, sharded stage guides), embedded Riftspec Blueprints (`v0.6.0`) with Stage 1 `EXTRACT` integration, 8 specialist subagents (including security and optional compliance review), Spike (`spike/*`) / Small Work / Quick Change / Planned Work lanes, `worktree.mjs`, linked-worktree `verify-plan.mjs` support, `audit.mjs` + `--require-security`, `hook-helper.mjs guard`, `lessons.mjs export-solution` (`docs/solutions/`), enforced plan scope & `Reviewed Commit:` / `Evidence Quality` review gates, polyglot `test-diff.mjs` weakening checks, blueprint-drift nudges, PR gates, `UNVERIFIED` fallback for harnesses without subagents, free `0`-token `node gate.mjs` (`259` unit tests + `steering-lint` + `links-check`), and optional on-demand public `tests/e2e/` contributor suites (`8` suites: `7` offline, `1` online; `setup.mjs` is `0` tokens, running rubrics uses your own harness/model).
- **[Riftspec Webkit](https://github.com/TylerJPresley/riftspec-webkit)** (`v1.0.0`, [riftspec.com/webkit/](https://riftspec.com/webkit/) · [components](https://riftspec.com/webkit/components.html)) — Single self-contained AI web design skill (`skills/riftspec-webkit/`), embedded in Riftspec Agent Framework and installable standalone just like Blueprints (Layer 0 precedence, Layer 1 UX & visual critique, Layer 2 brand-neutral Tailwind v4 + DaisyUI v5 foundation, Layer 3 swappable Obsidian dark/light theme, Layer 4 web hygiene & 106-pair WCAG 2.1 AA + 1.4.11 check gate).

## Local Preview

Pure static HTML, CSS, and minimal vanilla JS — no build step or dependencies required.

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>.

## License

MIT (see [LICENSE](LICENSE))
