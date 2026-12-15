# Riftspec (`riftspec.com`)

Website for **Riftspec** (Public Beta) — a one-person open-source set of plain-Markdown specs and zero-dependency check scripts for spec-led agentic software development. Feedback is welcome via GitHub Issues on either project below.

## Projects

- **[Riftspec Blueprints](https://github.com/TylerJPresley/riftspec-blueprints)** (`v0.5.0`, [riftspec.com/blueprints/](https://riftspec.com/blueprints/)) — 3-layer specification standard (Vision, Structure, Detail) with structured discovery (`### Verified Baseline`, 2–3 competing Layer 2 approaches, tagged `questions.md` separation of routine Layer 3 defaults), zero-dependency lint, mechanical `--impact` tracing, single-file `export` CLI, and prose-first `PUBLISH` workflow.
- **[Riftspec Agent Framework](https://github.com/TylerJPresley/riftspec-agent-framework)** (`v0.6.0`, [riftspec.com/agent-framework/](https://riftspec.com/agent-framework/)) — Harness-agnostic framework for AI coding agents with 3-ring progressive context (~3.4k-token Ring 1 capped under 5k, sharded stage guides), embedded Riftspec Blueprints (`v0.5.0`), 8 specialist subagents (including optional compliance review), Spike (`spike/*`) / Small Work / Quick Change / Planned Work lanes, `worktree.mjs`, `hook-helper.mjs guard`, `lessons.mjs export-solution` (`docs/solutions/`), enforced plan scope & `Reviewed Commit:` / `Evidence Quality` review gates, polyglot `test-diff.mjs` weakening checks, blueprint-drift nudges, PR gates, `UNVERIFIED` fallback for harnesses without subagents, and deterministic verification scripts.

## Local Preview

Pure static HTML, CSS, and minimal vanilla JS — no build step or dependencies required.

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>.

## License

MIT (see [LICENSE](LICENSE))
