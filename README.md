<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo-horizontal-light.svg" />
  <source media="(prefers-color-scheme: light)" srcset="brand/logo-horizontal-dark.svg" />
  <img alt="RIFTSPEC" src="brand/logo-horizontal-light.svg" height="48" />
</picture>

# Riftspec (`riftspec.com`)

Website and brand home for **Riftspec** (Public Beta) — a one-person open-source set of plain-Markdown specs, zero-dependency check scripts, and a 3-axis interface design skill for spec-led agentic software development. Official brand guidelines, tokens, and vector logos live in [brand/BRAND.md](brand/BRAND.md).

## Projects

- **[Riftspec Blueprints](https://github.com/TylerJPresley/riftspec-blueprints)** (`v0.6.0`, [riftspec.com/blueprints/](https://riftspec.com/blueprints/)) — Standalone (and embedded) 3-layer specification standard (Vision, Structure, Detail) with brownfield `EXTRACT` workflow (`extract-inventory.mjs`, `extract-lint.mjs` across 17 checks, 4 lazy source playbooks for `docs`/`codebase`/`infra`/`conversations`, Owner Triage Queue), structured discovery (`### Verified Baseline`, 2–3 competing Layer 2 approaches, tagged `questions.md` separation of routine Layer 3 defaults), zero-dependency lint, mechanical `--impact` tracing, single-file `export` CLI, and prose-first `PUBLISH` workflow.
- **[Riftspec Agent Framework](https://github.com/TylerJPresley/riftspec-agent-framework)** (`v0.7.0`, [riftspec.com/agent-framework/](https://riftspec.com/agent-framework/) · [Interfaces](https://riftspec.com/interfaces/) · [Components](https://riftspec.com/interfaces/components.html) · [Engineering](https://riftspec.com/engineering/) · [Lifecycle](https://riftspec.com/lifecycle/)) — Harness-agnostic framework bringing together embedded Riftspec Blueprints (`v0.6.0`), native Riftspec Interfaces (`v0.1.0`, self-contained 3-axis AI interface skill for Web/Mobile/Desktop/CLI with overrideable Web Tailwind v4 + DaisyUI v5 + Obsidian default and 106-pair WCAG verification), native Riftspec Engineering (`E1–E7` invariants, 7 core domains, 5 system archetypes, repro-first debugging, and `audit.mjs`), and native Riftspec Lifecycle (3-ring progressive context ~3.4k tokens capped under 5k, 4 proportional lanes + emergency hotfix/rollback, 5 stages + release cutover, 8 specialist subagents, `worktree.mjs`, `verify-plan.mjs`, `test-diff.mjs`, `hook-helper.mjs guard`, `lessons.mjs`, PR gates, `UNVERIFIED` fallback), plus `riftspec-optimization-loop` and `riftspec-teach`, free `0`-token `node gate.mjs` (`278` unit tests + `steering-lint` + `links-check`), and `8` public `tests/e2e/` contributor suites (`7` offline, `1` online).

## Local Preview

Pure static HTML, CSS, and minimal vanilla JS — no build step or dependencies required.

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>.

## License

MIT (see [LICENSE](LICENSE))
