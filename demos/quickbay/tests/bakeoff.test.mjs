import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = path.resolve(__dirname, "..");
const BAKEOFF_HTML = path.join(DEMO_ROOT, "bakeoff.html");
const SCORECARD_JSON = path.join(DEMO_ROOT, "bakeoff", "scorecard.json");
const PERSONAL_PATH_RE = /\/(?:home|Users)\/[a-zA-Z0-9._-]+\/|file:\/\/\//;

function readUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

test("bakeoff.html includes semantic landmarks, tabs, anti-FOUC bootstrap, GTM, JSON-LD, and <noscript> links", () => {
  const html = readUtf8(BAKEOFF_HTML);

  assert.match(html, /<!doctype html>/i);
  assert.match(html, /<html\b[^>]*\blang="en"[^>]*data-theme="obsidian-dark"/i);
  assert.match(html, /GTM-KW5PH42P/);
  assert.match(html, /https:\/\/riftspec\.com\/assets\/og-card\.png\?v=20261219/);
  assert.match(html, /<script type="application\/ld\+json">/i);
  assert.match(html, /quickbay-bakeoff-theme:v1/);
  assert.match(html, /quickbay-admin:v1/);
  assert.match(html, /riftspec-v3-theme/);
  assert.match(html, /href="\.\/bakeoff-theme\.css"/i);
  assert.match(html, /href="\.\/styles\.css"/i);
  assert.match(html, /class="bo-story-steps"/i);
  assert.match(html, /53\/53/);
  assert.match(html, /81\/81 \(7 suites\)/);
  assert.match(html, /2557s/);
  assert.match(html, /62\/62 tests/);
  assert.match(html, /14\/14 tests/);
  assert.match(html, /112\/112 tests/);
  assert.match(html, /src="\.\/src\/bakeoff-viewer\.mjs"/i);
  assert.match(html, /id="bo-tab-builds"[^>]*role="tab"/i);
  assert.match(html, /id="bo-tab-scorecard"[^>]*role="tab"/i);
  assert.match(html, /<iframe\b[^>]*id="bo-preview-frame"/i);

  for (const h of ["agy", "kiro", "codex", "qwen"]) {
    assert.match(html, new RegExp(`href="\\./builds/${h}/index\\.html"`, "i"), `Missing noscript/direct link to builds/${h}/index.html`);
    assert.match(html, new RegExp(`href="\\./bakeoff/extract-${h}\\.md"`, "i"), `Missing noscript/direct link to bakeoff/extract-${h}.md`);
  }
});

test("bakeoff/scorecard.json is valid public JSON with all 4 harnesses, valid relative links, and zero personal paths", () => {
  const raw = readUtf8(SCORECARD_JSON);
  assert.doesNotMatch(raw, PERSONAL_PATH_RE, "scorecard.json must not contain personal paths");

  const data = JSON.parse(raw);
  assert.equal(data.headline.runsPassed, 8);
  assert.equal(data.headline.runsTotal, 8);
  assert.equal(data.headline.wcagPairs, "53/53");
  assert.equal(data.headline.validCitations, 481);
  assert.equal(data.harnesses.length, 4);

  const ids = data.harnesses.map((h) => h.id);
  assert.deepEqual(ids, ["agy", "kiro", "codex", "qwen"]);

  const expectedTests = {
    agy: "81/81 (7 suites)",
    kiro: "62/62 (6 suites)",
    codex: "14/14 (4 suites)",
    qwen: "112/112 (8 suites)",
  };

  for (const h of data.harnesses) {
    assert.equal(h.trackA.score, "6/6 PASS");
    assert.equal(h.trackA.wcag, "53/53");
    assert.equal(h.trackA.unitTestsDisplay, expectedTests[h.id]);
    assert.equal(h.trackA.verdict, "PASS");
    assert.equal(h.trackB.verdict, "PASS");
    assert.equal(fs.existsSync(path.resolve(DEMO_ROOT, h.trackA.buildUrl)), true, `Missing ${h.trackA.buildUrl}`);
    assert.equal(fs.existsSync(path.resolve(DEMO_ROOT, h.trackA.blueprintsUrl)), true, `Missing ${h.trackA.blueprintsUrl}`);
    assert.equal(fs.existsSync(path.resolve(DEMO_ROOT, h.trackB.briefUrl)), true, `Missing ${h.trackB.briefUrl}`);
  }
});

test("builds/{agy,kiro,codex,qwen}/ contain only clean static runtime files with zero personal paths", () => {
  const forbiddenNames = new Set([".git", "_internal", "tests", "gate.mjs", "PROMPT.md", "package.json", ".gitignore"]);

  function walk(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else out.push(full);
    }
    return out;
  }

  for (const h of ["agy", "kiro", "codex", "qwen"]) {
    const buildDir = path.join(DEMO_ROOT, "builds", h);
    assert.equal(fs.existsSync(buildDir), true, `Missing builds/${h}`);
    const topEntries = fs.readdirSync(buildDir);
    for (const name of topEntries) {
      assert.equal(forbiddenNames.has(name), false, `Forbidden artifact ${name} copied into builds/${h}`);
    }
    for (const required of ["index.html", "blueprints.html", "theme.css", "styles.css", "src", "docs"]) {
      assert.equal(fs.existsSync(path.join(buildDir, required)), true, `Missing ${required} in builds/${h}`);
    }
    for (const fp of walk(buildDir)) {
      const text = readUtf8(fp);
      assert.doesNotMatch(text, PERSONAL_PATH_RE, `Personal path found in ${path.relative(DEMO_ROOT, fp)}`);
    }
  }
});

test("src/bakeoff-viewer.mjs imports cleanly in Node and parses all 4 extracted briefs safely", async () => {
  const mod = await import("../src/bakeoff-viewer.mjs");

  assert.equal(mod.resolveHarnessId("KIRO"), "kiro");
  assert.equal(mod.resolveHarnessId("qwen"), "qwen");
  assert.equal(mod.resolveHarnessId("unknown"), "agy");

  assert.equal(mod.sanitizeMarkdownHref("https://riftspec.com/"), "https://riftspec.com/");
  assert.equal(mod.sanitizeMarkdownHref("./bakeoff/extract-agy.md"), "./bakeoff/extract-agy.md");
  assert.equal(mod.sanitizeMarkdownHref("javascript:alert(1)"), null);
  assert.equal(mod.sanitizeMarkdownHref("data:text/html,<script>"), null);

  assert.equal(mod.resolveTabKeyIndex(0, "ArrowRight", 4), 1);
  assert.equal(mod.resolveTabKeyIndex(0, "ArrowLeft", 4), 3);
  assert.equal(mod.resolveTabKeyIndex(2, "Home", 4), 0);
  assert.equal(mod.resolveTabKeyIndex(1, "End", 4), 3);

  for (const h of ["agy", "kiro", "codex", "qwen"]) {
    const briefPath = path.join(DEMO_ROOT, "bakeoff", `extract-${h}.md`);
    const parsed = mod.parseExtractMarkdown(readUtf8(briefPath));
    assert.ok(parsed.headings.length >= 4, `Expected >= 4 headings in extract-${h}.md`);
    assert.ok(parsed.blocks.some((b) => b.type === "table"), `Expected pipe table in extract-${h}.md`);
    assert.ok(parsed.blocks.some((b) => b.type === "ul" || b.type === "ol"), `Expected list in extract-${h}.md`);
  }
});

test("index.html and blueprints.html link cleanly to ./bakeoff.html", () => {
  const indexHtml = readUtf8(path.join(DEMO_ROOT, "index.html"));
  const blueprintsHtml = readUtf8(path.join(DEMO_ROOT, "blueprints.html"));

  assert.match(indexHtml, /href="\.\/bakeoff\.html"/i, "index.html missing ./bakeoff.html link");
  assert.match(blueprintsHtml, /href="\.\/bakeoff\.html"/i, "blueprints.html missing ./bakeoff.html link");
});

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

test("bakeoff-viewer isolates per-harness localStorage slots and restores host snapshot verbatim", async () => {
  const mod = await import("../src/bakeoff-viewer.mjs");

  const hostPayload = JSON.stringify({
    version: 1,
    theme: "dark",
    appointments: [{ id: "apt-sentinel", customerName: "SENTINEL_USER_BOOKING" }],
  });
  const agyPayload = JSON.stringify({
    version: 1,
    theme: "dark",
    appointments: [{ id: "apt-agy-1", customerName: "AGY Sample Customer" }],
  });
  const qwenPayload = JSON.stringify({
    schemaVersion: 1,
    appointments: [{ id: "apt-qwen-1", customerName: "Qwen Sample Customer" }],
    savedAt: "2026-12-22T00:00:00.000Z",
  });

  const storage = createMemoryStorage({
    [mod.QUICKBAY_STORAGE_KEY]: hostPayload,
    [mod.HOST_THEME_KEY]: "obsidian-dark",
  });

  // 1. Activate AGY first: captures original host snapshot and clears quickbay-admin:v1 for clean seed
  const stepAgy1 = mod.activateHarnessStorage(null, "agy", storage);
  assert.equal(stepAgy1.ok, true);
  assert.equal(stepAgy1.activeHarness, "agy");
  assert.equal(storage.getItem(mod.QUICKBAY_STORAGE_KEY), null);
  assert.ok(storage.getItem(mod.HOST_BACKUP_KEY), "host backup must be persisted");

  // Simulate AGY writing its v1 payload
  storage.setItem(mod.QUICKBAY_STORAGE_KEY, agyPayload);

  // 2. Switch AGY -> Qwen: AGY payload moves to agy slot, quickbay-admin:v1 clears for Qwen
  const stepQwen = mod.activateHarnessStorage("agy", "qwen", storage);
  assert.equal(stepQwen.ok, true);
  assert.equal(storage.getItem(mod.slotKey("agy")), agyPayload);
  assert.equal(storage.getItem(mod.QUICKBAY_STORAGE_KEY), null);

  // Simulate Qwen writing its schemaVersion: 1 payload AND a harness mutating riftspec-v3-theme
  storage.setItem(mod.QUICKBAY_STORAGE_KEY, qwenPayload);
  storage.setItem(mod.HOST_THEME_KEY, "obsidian-light");

  // 3. Switch Qwen -> AGY: Qwen payload is isolated in qwen slot, host theme restored, AGY v1 payload restored intact
  const stepAgy2 = mod.activateHarnessStorage("qwen", "agy", storage);
  assert.equal(stepAgy2.ok, true);
  assert.equal(storage.getItem(mod.slotKey("qwen")), qwenPayload);
  assert.equal(storage.getItem(mod.QUICKBAY_STORAGE_KEY), agyPayload);
  assert.equal(storage.getItem(mod.HOST_THEME_KEY), "obsidian-dark");

  // 4. Abnormal tab close recovery: calling captureHostBackup while HOST_BACKUP_KEY exists must NOT overwrite host backup
  const preserved = mod.captureHostBackup(storage);
  assert.deepEqual(preserved, { quickbayRaw: hostPayload, hostThemeRaw: "obsidian-dark" });

  // 5. Bakeoff theme toggle persists to quickbay-bakeoff-theme:v1 without touching quickbay-admin:v1 or riftspec-v3-theme
  assert.equal(mod.readBakeoffTheme(storage), "dark");
  assert.equal(mod.writeBakeoffTheme("light", storage), "light");
  assert.equal(storage.getItem(mod.BAKEOFF_THEME_KEY), "light");
  assert.equal(mod.readBakeoffTheme(storage), "light");
  assert.equal(storage.getItem(mod.QUICKBAY_STORAGE_KEY), agyPayload);
  assert.equal(storage.getItem(mod.HOST_THEME_KEY), "obsidian-dark");

  // 6. Restore host storage: restores original sentinel appointment + host theme verbatim and removes HOST_BACKUP_KEY
  const restored = mod.restoreHostStorage("agy", storage);
  assert.deepEqual(restored, { ok: true, restored: true });
  assert.equal(storage.getItem(mod.QUICKBAY_STORAGE_KEY), hostPayload);
  assert.equal(storage.getItem(mod.HOST_THEME_KEY), "obsidian-dark");
  assert.equal(storage.getItem(mod.HOST_BACKUP_KEY), null);
  assert.equal(storage.getItem(mod.slotKey("agy")), agyPayload);
  assert.equal(storage.getItem(mod.slotKey("qwen")), qwenPayload);

  // 7. Subsequent restoreHostStorage is a safe idempotent no-op
  assert.deepEqual(mod.restoreHostStorage(null, storage), { ok: true, restored: false });
  assert.equal(storage.getItem(mod.QUICKBAY_STORAGE_KEY), hostPayload);
});
