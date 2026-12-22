#!/usr/bin/env node
/**
 * QuickBay Auto Service — Zero-dependency deterministic verification gate.
 * Runs:
 *   1. JS syntax checks across src/*.mjs, tests/*.mjs, and gate.mjs
 *   2. All node --test unit & UI contract suites
 *   3. Sample shop schedule invariants (Catalog + Scheduler)
 *   4. Static XSS, CDN, relative subpath, and personal-path hygiene scan
 *   5. Strict Riftspec Blueprint lint (riftspec-blueprints-lint.mjs --strict)
 *   6. Cool Grey & Moss Light WCAG 2.1 AA + 1.4.11 theme verification (53/53 pairs)
 *   7. Obsidian Bake-Off host theme verification (106/106 dual-mode pairs)
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = __dirname;
const REPO_ROOT = path.resolve(DEMO_ROOT, "..", "..");

let failures = 0;

function pass(label, detail = "") {
  console.log(`PASS: ${label}${detail ? ` — ${detail}` : ""}`);
}

function fail(label, detail = "") {
  console.error(`FAIL: ${label}${detail ? ` — ${detail}` : ""}`);
  failures += 1;
}

function runNode(args, label) {
  const res = spawnSync(process.execPath, args, {
    cwd: DEMO_ROOT,
    encoding: "utf8",
    stdio: "pipe",
  });
  if (res.status !== 0) {
    const out = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
    fail(label, `exit ${res.status ?? "unknown"}\n${out}`);
    return false;
  }
  return true;
}

function locateSkillScript(skillName, scriptFile) {
  const candidates = [];
  if (process.env.RIFTSPEC_SKILLS_DIR) {
    candidates.push(path.join(process.env.RIFTSPEC_SKILLS_DIR, skillName, "scripts", scriptFile));
  }
  candidates.push(
    path.resolve(REPO_ROOT, "..", "riftspec-agent-framework", "skills", skillName, "scripts", scriptFile)
  );
  const home = os.homedir();
  for (const rel of [
    path.join(".gemini", "config", "skills"),
    path.join(".agents", "skills"),
    path.join(".claude", "skills"),
    path.join(".kiro", "skills"),
    path.join(".codex", "skills"),
  ]) {
    candidates.push(path.join(home, rel, skillName, "scripts", scriptFile));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function listFilesByExt(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(ext))
    .sort()
    .map((name) => path.join(dir, name));
}

// 1. JS syntax checks
{
  const jsFiles = [
    ...listFilesByExt(path.join(DEMO_ROOT, "src"), ".mjs"),
    ...listFilesByExt(path.join(DEMO_ROOT, "tests"), ".mjs"),
    path.join(DEMO_ROOT, "gate.mjs"),
  ];
  let allOk = true;
  for (const fp of jsFiles) {
    if (!runNode(["--check", fp], `syntax check (${path.relative(DEMO_ROOT, fp)})`)) {
      allOk = false;
    }
  }
  if (allOk) {
    pass("JS syntax checks", `${jsFiles.length} ES modules`);
  }
}

// 2. All unit & UI contract tests
{
  const testFiles = listFilesByExt(path.join(DEMO_ROOT, "tests"), ".test.mjs");
  if (testFiles.length < 4) {
    fail("Unit & UI contract tests", `expected >= 4 test suites, found ${testFiles.length}`);
  } else if (runNode(["--test", ...testFiles], "Unit & UI contract tests")) {
    pass("Unit & UI contract tests", `${testFiles.length} suites`);
  }
}

// 3. Sample shop schedule invariants (Catalog + Scheduler)
{
  try {
    const catalog = await import(pathToFileURL(path.join(DEMO_ROOT, "src", "catalog.mjs")).href);
    const scheduler = await import(pathToFileURL(path.join(DEMO_ROOT, "src", "scheduler.mjs")).href);

    const anchorDate = "2026-12-18";
    const bays = catalog.getBays();
    const services = catalog.getServices();
    const sample = catalog.createSampleAppointments(anchorDate);
    const check = scheduler.validateScheduleInvariants(sample);
    const kpis = scheduler.computeDailyKpis(sample, anchorDate);
    const board = scheduler.getBayBoardSnapshot(sample, anchorDate);

    const errors = [];
    if (bays.length !== 3) errors.push(`expected 3 bays, found ${bays.length}`);
    if (services.length !== 5) errors.push(`expected 5 service packages, found ${services.length}`);
    if (sample.length < 18) errors.push(`expected >= 18 sample appointments, found ${sample.length}`);
    if (!check.valid) errors.push(...check.errors);
    if (kpis.baysOccupied > bays.length) {
      errors.push(`baysOccupied (${kpis.baysOccupied}) exceeded totalBays (${bays.length})`);
    }
    if (board.length !== 3) errors.push(`expected 3 bay board columns, found ${board.length}`);
    if (!kpis.nextOpenSlot) errors.push("expected an available nextOpenSlot on sample shop day");

    if (errors.length > 0) {
      fail("Sample shop schedule invariants", errors.join("; "));
    } else {
      pass(
        "Sample shop schedule invariants",
        `3 bays, 5 packages, ${sample.length} sample appointments (${kpis.totalBooked} today, ${kpis.baysOccupied}/3 active bays, 0 conflicts)`
      );
    }
  } catch (err) {
    fail("Sample shop schedule invariants", err instanceof Error ? err.message : String(err));
  }
}

// 4. Static XSS, CDN, subpath, and personal-path hygiene scan
{
  const scanErrors = [];
  const srcFiles = listFilesByExt(path.join(DEMO_ROOT, "src"), ".mjs");
  const xssRules = [
    { name: "innerHTML", re: /\.\s*innerHTML\b/ },
    { name: "outerHTML", re: /\.\s*outerHTML\b/ },
    { name: "insertAdjacentHTML", re: /\.\s*insertAdjacentHTML\b/ },
    { name: "document.write", re: /\bdocument\s*\.\s*write(?:ln)?\s*\(/ },
    { name: "eval()", re: /\beval\s*\(/ },
    { name: "new Function", re: /\bnew\s+Function\s*\(/ },
  ];

  for (const fp of srcFiles) {
    const content = fs.readFileSync(fp, "utf8");
    for (const rule of xssRules) {
      if (rule.re.test(content)) {
        scanErrors.push(`${path.relative(DEMO_ROOT, fp)} matched forbidden sink ${rule.name}`);
      }
    }
  }

  const webFiles = [
    path.join(DEMO_ROOT, "index.html"),
    path.join(DEMO_ROOT, "blueprints.html"),
    path.join(DEMO_ROOT, "bakeoff.html"),
    path.join(DEMO_ROOT, "theme.css"),
    path.join(DEMO_ROOT, "bakeoff-theme.css"),
    path.join(DEMO_ROOT, "styles.css"),
    ...srcFiles,
  ];
  const cdnRe =
    /https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.tailwindcss\.com)/i;
  const rootAssetsRe = /(?:href|src|url)\s*[=(]\s*["']?\/assets\//i;
  for (const fp of webFiles) {
    if (!fs.existsSync(fp)) {
      scanErrors.push(`missing expected file ${path.relative(DEMO_ROOT, fp)}`);
      continue;
    }
    const content = fs.readFileSync(fp, "utf8");
    if (cdnRe.test(content)) {
      scanErrors.push(`${path.relative(DEMO_ROOT, fp)} references external CDN`);
    }
    if (rootAssetsRe.test(content)) {
      scanErrors.push(`${path.relative(DEMO_ROOT, fp)} uses root-anchored /assets/ path`);
    }
  }

  const allTextFiles = [
    ...webFiles,
    path.join(DEMO_ROOT, "gate.mjs"),
    path.join(DEMO_ROOT, "README.md"),
    path.join(DEMO_ROOT, "bakeoff", "scorecard.json"),
    ...listFilesByExt(path.join(DEMO_ROOT, "bakeoff"), ".md"),
    ...listFilesByExt(path.join(DEMO_ROOT, "tests"), ".mjs"),
  ];
  const personalPathRe = /\/(?:home|Users)\/[a-zA-Z0-9._-]+\/|file:\/\/\//;
  for (const fp of allTextFiles) {
    if (!fs.existsSync(fp)) continue;
    const content = fs.readFileSync(fp, "utf8");
    if (personalPathRe.test(content)) {
      scanErrors.push(`${path.relative(DEMO_ROOT, fp)} contains a personal/absolute filesystem path`);
    }
  }

  if (scanErrors.length > 0) {
    fail("Static XSS / subpath / hygiene scan", scanErrors.join("; "));
  } else {
    pass("Static XSS / subpath / hygiene scan", "zero XSS sinks, zero CDNs, relative ./ paths, zero personal paths");
  }
}

// 5. Strict Riftspec Blueprint lint + Publish lint
{
  const lintScript = locateSkillScript("riftspec-blueprints", "riftspec-blueprints-lint.mjs");
  const bpDir = path.join(DEMO_ROOT, "docs", "blueprints");
  if (!lintScript) {
    fail("Blueprint strict lint", "could not locate riftspec-blueprints-lint.mjs (set RIFTSPEC_SKILLS_DIR)");
  } else if (runNode([lintScript, "--strict", bpDir], "Blueprint strict lint")) {
    pass("Blueprint strict lint", "docs/blueprints passed --strict");
  }

  const pubLintScript = locateSkillScript("riftspec-blueprints", "riftspec-blueprints-publish-lint.mjs");
  const pubPath = path.join(DEMO_ROOT, "docs", "published.md");
  if (!pubLintScript) {
    fail("Published blueprint lint", "could not locate riftspec-blueprints-publish-lint.mjs (set RIFTSPEC_SKILLS_DIR)");
  } else if (!fs.existsSync(pubPath)) {
    fail("Published blueprint lint", "missing docs/published.md");
  } else if (runNode([pubLintScript, pubPath], "Published blueprint lint")) {
    pass("Published blueprint lint", "docs/published.md passed riftspec-blueprints-publish-lint");
  }
}

// 6. Theme WCAG 2.1 AA + 1.4.11 checks (QuickBay Light-Only 53/53 + Bake-Off Obsidian Dual 106/106)
{
  const verifyScript = locateSkillScript("riftspec-interfaces", "riftspec-interfaces-verify.mjs");
  const themePath = path.join(DEMO_ROOT, "theme.css");
  const bakeoffThemePath = path.join(DEMO_ROOT, "bakeoff-theme.css");
  if (!verifyScript) {
    fail("WCAG theme verification", "could not locate riftspec-interfaces-verify.mjs (set RIFTSPEC_SKILLS_DIR)");
  } else {
    if (runNode([verifyScript, "--theme-css", themePath, "--mode", "light"], "Cool Grey & Moss Light WCAG verification")) {
      pass("Cool Grey & Moss Light WCAG verification", "theme.css passed 53/53 light-mode WCAG 2.1 AA + 1.4.11 pairs");
    }
    if (runNode([verifyScript, "--theme-css", bakeoffThemePath], "Obsidian Bake-Off WCAG verification")) {
      pass("Obsidian Bake-Off WCAG verification", "bakeoff-theme.css passed 106/106 dual-mode WCAG 2.1 AA + 1.4.11 pairs");
    }
  }
}

if (failures > 0) {
  console.error(`\nQuickBay Auto Service gate FAILED (${failures} check${failures === 1 ? "" : "s"}).`);
  process.exit(1);
}

console.log("\nQuickBay Auto Service gate PASSED (8/8 checks).");
