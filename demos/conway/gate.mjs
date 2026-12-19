#!/usr/bin/env node
/**
 * Explore Conway — Zero-dependency deterministic verification gate.
 * Runs syntax checks, unit/contract tests, dataset >=4.0 quality floor & business details audit,
 * local WebP asset resolution, static XSS/CDN/subpath/personal-path hygiene,
 * strict Riftspec Blueprint lint, and Obsidian WCAG 2.1 AA + 1.4.11 theme verification.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

function isSafeHttpsUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function isValidPhone(value) {
  if (typeof value !== "string") return false;
  if (value.length === 0) return true;
  if (!/^[0-9+().\-\s]+$/.test(value)) return false;
  const digits = value.match(/[0-9]/g);
  return digits !== null && digits.length >= 7;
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

// 2. Unit & UI contract tests
{
  const testFiles = listFilesByExt(path.join(DEMO_ROOT, "tests"), ".test.mjs");
  if (testFiles.length === 0) {
    fail("Unit & UI contract tests", "no test files found");
  } else if (runNode(["--test", ...testFiles], "Unit & UI contract tests")) {
    pass("Unit & UI contract tests", `${testFiles.length} suites`);
  }
}

// 3. Dataset >= 4.0 quality floor, business details & exclusions audit
{
  const dataPath = path.join(DEMO_ROOT, "data", "venues.json");
  try {
    const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
    const errors = [];
    if (!Array.isArray(data.venues) || data.venues.length !== 32) {
      errors.push(`expected 32 venues, found ${Array.isArray(data.venues) ? data.venues.length : "non-array"}`);
    }
    if (!Array.isArray(data.categories) || data.categories.length !== 7) {
      errors.push("expected 7 CVB categories");
    }
    if (!Array.isArray(data.pickerGroups) || data.pickerGroups.length !== 4) {
      errors.push("expected 4 pickerGroups");
    } else {
      const groupIds = new Set(data.pickerGroups.map((g) => g.id));
      for (const reqId of ["food", "things-to-do", "family", "any"]) {
        if (!groupIds.has(reqId)) {
          errors.push(`missing required pickerGroup "${reqId}"`);
        }
      }
    }
    const banned = [
      "wunderhaus",
      "purple cow",
      "spec ops",
      "board & brush",
      "urban air",
      "conway family bowl",
    ];
    const foodCategories = new Set(["coffee-bakeries", "dining", "breweries-nightlife"]);
    let phonesCount = 0;
    let websitesCount = 0;
    let menuUrlsCount = 0;
    for (const v of data.venues || []) {
      if (typeof v.rating !== "number" || !Number.isFinite(v.rating) || v.rating < 4.0 || v.rating > 5.0) {
        errors.push(`rating out of bounds on ${v.id}: ${v.rating}`);
      }
      if (typeof v.hours !== "string" || v.hours.trim().length === 0) {
        errors.push(`missing non-empty hours on ${v.id}`);
      }
      if (typeof v.address !== "string" || v.address.trim().length === 0) {
        errors.push(`missing non-empty address on ${v.id}`);
      }
      if (!isValidPhone(v.phone)) {
        errors.push(`invalid phone on ${v.id}: ${String(v.phone)}`);
      } else if (v.phone.length > 0) {
        phonesCount += 1;
      }
      if (typeof v.website !== "string") {
        errors.push(`non-string website on ${v.id}`);
      } else if (v.website.length > 0) {
        if (!isSafeHttpsUrl(v.website)) {
          errors.push(`non-https website on ${v.id}: ${v.website}`);
        } else {
          websitesCount += 1;
        }
      }
      if (typeof v.menuUrl !== "string") {
        errors.push(`non-string menuUrl on ${v.id}`);
      } else if (foodCategories.has(v.category)) {
        if (!isSafeHttpsUrl(v.menuUrl)) {
          errors.push(`food/drink venue missing valid https menuUrl on ${v.id}: ${v.menuUrl}`);
        } else {
          menuUrlsCount += 1;
        }
      } else if (v.menuUrl.length > 0 && !isSafeHttpsUrl(v.menuUrl)) {
        errors.push(`non-https menuUrl on ${v.id}: ${v.menuUrl}`);
      }
      const low = `${v.id} ${v.name}`.toLowerCase();
      for (const b of banned) {
        if (low.includes(b)) errors.push(`banned/closed venue present: ${v.id}`);
      }
    }
    if (menuUrlsCount !== 17) {
      errors.push(`expected 17/17 Food & Drink venues with valid https menuUrl, found ${menuUrlsCount}`);
    }
    const fiocchi = (data.venues || []).find((v) => v.id === "fiocchi-shooting-sports-complex");
    if (!fiocchi || !/mayflower/i.test(fiocchi.area)) {
      errors.push("missing Mayflower distance disclosure on fiocchi-shooting-sports-complex");
    }
    if (errors.length > 0) {
      fail("Dataset >= 4.0 quality floor & business details", errors.join("; "));
    } else {
      pass(
        "Dataset >= 4.0 quality floor & business details",
        `32 open verified venues (32/32 hours, ${phonesCount}/32 phone, ${websitesCount}/32 https websites, ${menuUrlsCount}/17 Food & Drink menu URLs), 7 categories, 4 picker groups`
      );
    }
  } catch (err) {
    fail("Dataset >= 4.0 quality floor & business details", err instanceof Error ? err.message : String(err));
  }
}

// 4. Local WebP image assets verification (0 missing assets, 0 external image URLs)
{
  const dataPath = path.join(DEMO_ROOT, "data", "venues.json");
  const imagesDir = path.join(DEMO_ROOT, "assets", "images");
  const localImgRe = /^\.\/assets\/images\/[a-z0-9][a-z0-9-]*\.webp$/;
  try {
    const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
    const imgErrors = [];
    const resolvedFiles = new Set();
    let photoCount = 0;
    let illustrationCount = 0;

    for (const v of data.venues || []) {
      const img = v.image;
      if (!img || typeof img !== "object" || Array.isArray(img)) {
        imgErrors.push(`missing image object on ${v.id}`);
        continue;
      }
      if (typeof img.src !== "string" || !localImgRe.test(img.src)) {
        imgErrors.push(`invalid or external image.src on ${v.id}: ${String(img.src)}`);
        continue;
      }
      const resolved = path.resolve(DEMO_ROOT, img.src);
      if (!resolved.startsWith(imagesDir + path.sep)) {
        imgErrors.push(`image.src escapes assets/images on ${v.id}: ${img.src}`);
        continue;
      }
      if (!fs.existsSync(resolved) || fs.statSync(resolved).size <= 0) {
        imgErrors.push(`missing or empty image asset on ${v.id}: ${img.src}`);
        continue;
      }
      resolvedFiles.add(resolved);
      if (typeof img.alt !== "string" || img.alt.trim().length === 0) {
        imgErrors.push(`missing image.alt on ${v.id}`);
      }
      if (img.kind === "photo") {
        photoCount += 1;
        if (typeof img.credit !== "string" || img.credit.trim().length === 0) {
          imgErrors.push(`missing photo credit on ${v.id}`);
        }
        if (typeof img.creditUrl !== "string" || !img.creditUrl.startsWith("https://")) {
          imgErrors.push(`missing https:// creditUrl on photo venue ${v.id}`);
        }
      } else if (img.kind === "illustration") {
        illustrationCount += 1;
      } else {
        imgErrors.push(`invalid image.kind on ${v.id}: ${String(img.kind)}`);
      }
    }

    if (resolvedFiles.size !== 13) {
      imgErrors.push(`expected 13 unique local .webp assets on disk, found ${resolvedFiles.size}`);
    }
    const heroAsset = path.join(imagesDir, "hero-conway.webp");
    if (!fs.existsSync(heroAsset) || fs.statSync(heroAsset).size <= 0) {
      imgErrors.push("missing or empty ./assets/images/hero-conway.webp");
    }

    if (imgErrors.length > 0) {
      fail("Local WebP image assets", imgErrors.join("; "));
    } else {
      pass(
        "Local WebP image assets",
        `${(data.venues || []).length}/32 venues resolve to ${resolvedFiles.size} local ./assets/images/*.webp files (${photoCount} photos, ${illustrationCount} illustrations) + hero-conway.webp`
      );
    }
  } catch (err) {
    fail("Local WebP image assets", err instanceof Error ? err.message : String(err));
  }
}

// 5. Static XSS, CDN, subpath, and personal-path hygiene scan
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
    path.join(DEMO_ROOT, "theme.css"),
    path.join(DEMO_ROOT, "styles.css"),
    ...srcFiles,
  ];
  const cdnRe = /https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.tailwindcss\.com)/i;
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

// 6. Strict Riftspec Blueprint lint + Publish lint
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

// 7. Obsidian theme WCAG 2.1 AA + 1.4.11 check
{
  const verifyScript = locateSkillScript("riftspec-interfaces", "riftspec-interfaces-verify.mjs");
  const themePath = path.join(DEMO_ROOT, "theme.css");
  if (!verifyScript) {
    fail("Obsidian WCAG theme verification", "could not locate riftspec-interfaces-verify.mjs (set RIFTSPEC_SKILLS_DIR)");
  } else if (runNode([verifyScript, "--theme-css", themePath], "Obsidian WCAG theme verification")) {
    pass("Obsidian WCAG theme verification", "theme.css passed 106/106 WCAG 2.1 AA + 1.4.11 pairs");
  }
}

if (failures > 0) {
  console.error(`\nExplore Conway gate FAILED (${failures} check${failures === 1 ? "" : "s"}).`);
  process.exit(1);
}

console.log("\nExplore Conway gate PASSED (8/8 checks).");
