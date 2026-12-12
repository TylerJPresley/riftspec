# Riftspec (`riftspec.com`)

Website for **Riftspec** (Public Beta) — a one-person open-source set of plain-Markdown specs and zero-dependency check scripts for spec-led agentic software development. Feedback is welcome via GitHub Issues on either project below.

## Projects

- **[Riftspec Blueprints](https://github.com/TylerJPresley/riftspec-blueprints)** (`v0.3.0`, [riftspec.com/blueprints/](https://riftspec.com/blueprints/)) — 3-layer specification standard (Vision, Structure, Detail) with zero-dependency lint, mechanical `--impact` tracing, single-file `export` CLI, and prose-first `PUBLISH` workflow.
- **[Riftspec Agent Framework](https://github.com/TylerJPresley/riftspec-agent-framework)** (`v0.4.0`, [riftspec.com/agent-framework/](https://riftspec.com/agent-framework/)) — Harness-agnostic framework for AI coding agents with 3-ring progressive context (~5k-token Ring 1), embedded Riftspec Blueprints (`v0.3.0`), 8 specialist subagents (including optional compliance review), Spike (`spike/*`) / Small / Planned lanes, enforced plan scope, blueprint-drift nudges, `.criteria` strength lint, worktrees, PR gates, `UNVERIFIED` fallback for harnesses without subagents, and deterministic verification scripts.

## Local Preview

Pure static HTML, CSS, and minimal vanilla JS — no build step or dependencies required.

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>.

## License

MIT (see [LICENSE](LICENSE))
