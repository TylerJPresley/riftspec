import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(DEMO_ROOT, "src");
const INDEX_PATH = path.join(DEMO_ROOT, "index.html");
const BLUEPRINTS_HTML_PATH = path.join(DEMO_ROOT, "blueprints.html");
const THEME_PATH = path.join(DEMO_ROOT, "theme.css");
const BAKEOFF_THEME_PATH = path.join(DEMO_ROOT, "bakeoff-theme.css");
const STYLES_PATH = path.join(DEMO_ROOT, "styles.css");

function readUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function listSrcModules() {
  return fs
    .readdirSync(SRC_DIR)
    .filter((name) => name.endsWith(".mjs"))
    .sort()
    .map((name) => path.join(SRC_DIR, name));
}

test("index.html includes semantic landmarks, sidebar nav, skip link, live announcer, and native dialogs", () => {
  const html = readUtf8(INDEX_PATH);

  assert.match(html, /<!doctype html>/i, "Missing HTML5 doctype");
  assert.match(html, /<html\b[^>]*\blang="en"/i, 'Missing lang="en" on <html>');
  assert.match(html, /<a\b[^>]*href="#main"[^>]*class="[^"]*skip-link/i, "Missing skip-to-main link");
  assert.match(html, /<aside\b[^>]*id="app-sidebar"/i, "Missing <aside id='app-sidebar'> landmark");
  assert.match(html, /<nav\b[^>]*aria-label=/i, "Missing labeled <nav> landmark");
  assert.match(html, /<header\b[^>]*class="[^"]*site-header/i, "Missing <header> landmark");
  assert.match(html, /<main\b[^>]*id="main"/i, 'Missing <main id="main"> landmark');
  assert.match(html, /<footer\b[^>]*class="[^"]*site-footer/i, "Missing <footer> landmark");
  assert.match(
    html,
    /id="live-announcer"[^>]*aria-live="polite"|aria-live="polite"[^>]*id="live-announcer"/i,
    "Missing #live-announcer polite live region"
  );

  // Native <dialog> elements for booking, customer history drawer, import, and confirmed reset
  assert.match(html, /<dialog\b[^>]*id="appointment-dialog"/i, 'Missing <dialog id="appointment-dialog">');
  assert.match(html, /<dialog\b[^>]*id="history-dialog"/i, 'Missing <dialog id="history-dialog">');
  assert.match(html, /<dialog\b[^>]*id="import-dialog"/i, 'Missing <dialog id="import-dialog">');
  assert.match(html, /<dialog\b[^>]*id="reset-dialog"/i, 'Missing <dialog id="reset-dialog">');

  // Core workstation sections & Light-Only theme contract (zero dark/light toggle)
  assert.match(html, /<section\b[^>]*id="overview"/i, 'Missing <section id="overview">');
  assert.match(html, /<section\b[^>]*id="bays"/i, 'Missing <section id="bays">');
  assert.match(html, /<section\b[^>]*id="queue"/i, 'Missing <section id="queue">');
  assert.match(html, /<section\b[^>]*id="data"/i, 'Missing <section id="data">');
  assert.doesNotMatch(html, /data-theme-toggle=/i, "Light-Only QuickBay must not render a dark/light theme toggle");
  assert.match(html, /href="\.\/blueprints\.html"/i, "Missing ./blueprints.html link");
  assert.match(html, /href="https:\/\/riftspec\.com\/"/i, "Missing https://riftspec.com/ link");
});

test("index.html and blueprints.html use relative ./ paths, inline SVG favicon, zero CDN, and Light-Only Cool Grey & Moss theme", () => {
  for (const [label, filePath] of [
    ["index.html", INDEX_PATH],
    ["blueprints.html", BLUEPRINTS_HTML_PATH],
  ]) {
    const html = readUtf8(filePath);
    const headMatch = html.match(/<head>([\s\S]*?)<\/head>/i);
    assert.ok(headMatch, `${label} missing <head>`);
    const head = headMatch[1];

    assert.match(html, /<html\b[^>]*data-theme="moss-light"/i, `${label} must use data-theme="moss-light"`);
    assert.doesNotMatch(html, /obsidian-(?:dark|light)/i, `${label} must not reference Obsidian tokens`);
    assert.doesNotMatch(html, /riftspec-v3-theme/i, `${label} must not read or write riftspec-v3-theme`);
    assert.doesNotMatch(html, /data-theme-toggle=/i, `${label} must not include a theme toggle`);
    assert.match(head, /<link\b[^>]*href="\.\/theme\.css"/i, `${label} missing relative ./theme.css`);
    assert.match(head, /<link\b[^>]*href="\.\/styles\.css"/i, `${label} missing relative ./styles.css`);
    assert.match(
      head,
      /<link\b[^>]*rel="icon"[^>]*type="image\/svg\+xml"[^>]*href="data:image\/svg\+xml,/i,
      `${label} missing inline SVG data-URI favicon`
    );
    assert.match(head, /<meta\b[^>]*name="theme-color"[^>]*content="#f2f4f5"/i, `${label} missing light #f2f4f5 theme-color meta tag`);

    assert.doesNotMatch(html, /(?:href|src)=["']\/assets\//i, `${label} uses root-anchored /assets/ path`);
    assert.doesNotMatch(
      html,
      /https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.tailwindcss\.com)/i,
      `${label} references external CDN`
    );
    assert.doesNotMatch(html, /<script\b[^>]*\bsrc=["']https?:\/\//i, `${label} references external script src`);
  }
});

test("all src/*.mjs modules contain zero XSS HTML injection sinks or dynamic code execution", () => {
  const modules = listSrcModules();
  assert.ok(modules.length >= 5, "Expected catalog, scheduler, storage, app, and blueprints-viewer modules");

  const forbiddenPatterns = [
    { name: "innerHTML", re: /\.\s*innerHTML\b/ },
    { name: "outerHTML", re: /\.\s*outerHTML\b/ },
    { name: "insertAdjacentHTML", re: /\.\s*insertAdjacentHTML\b/ },
    { name: "document.write", re: /\bdocument\s*\.\s*write(?:ln)?\s*\(/ },
    { name: "eval()", re: /\beval\s*\(/ },
    { name: "new Function", re: /\bnew\s+Function\s*\(/ },
    { name: "javascript: URL", re: /["'`]\s*javascript:/i },
  ];

  for (const filePath of modules) {
    const content = readUtf8(filePath);
    for (const rule of forbiddenPatterns) {
      assert.doesNotMatch(
        content,
        rule.re,
        `Forbidden sink (${rule.name}) found in ${path.basename(filePath)}`
      );
    }
  }
});

test("theme.css (Light-Only Cool Grey & Moss), bakeoff-theme.css (Obsidian), and styles.css enforce accessibility & reflow guards", () => {
  const themeCss = readUtf8(THEME_PATH);
  const bakeoffThemeCss = readUtf8(BAKEOFF_THEME_PATH);
  const stylesCss = readUtf8(STYLES_PATH);

  assert.match(themeCss, /:root,\s*\[data-theme="moss-light"\]/, "theme.css missing :root, [data-theme=\"moss-light\"]");
  assert.match(themeCss, /color-scheme:\s*light;/, "theme.css missing color-scheme: light");
  assert.doesNotMatch(themeCss, /obsidian-(?:dark|light)/i, "theme.css must not contain Obsidian theme blocks");
  assert.doesNotMatch(themeCss, /color-scheme:\s*dark/i, "theme.css must be Light-Only");

  assert.match(bakeoffThemeCss, /\[data-theme="obsidian-dark"\]/, "bakeoff-theme.css missing obsidian-dark");
  assert.match(bakeoffThemeCss, /\[data-theme="obsidian-light"\]/, "bakeoff-theme.css missing obsidian-light");
  assert.match(
    bakeoffThemeCss,
    /@media\s*\(prefers-color-scheme:\s*light\)/,
    "bakeoff-theme.css missing no-JS prefers-color-scheme: light fallback"
  );

  assert.match(stylesCss, /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/i, "styles.css missing [hidden] safeguard");
  assert.match(stylesCss, /:focus-visible/, "styles.css missing :focus-visible rule");
  assert.match(stylesCss, /\.site-header\s*\{[^}]*position:\s*static/i, "styles.css must keep header static on mobile/tablet");
  assert.match(
    stylesCss,
    /@media\s*\(min-width:\s*1024px\)\s*\{[\s\S]*?scroll-padding-top:\s*5\.25rem[\s\S]*?\.site-header,\s*\.bp-page-header\s*\{[^}]*position:\s*sticky/i,
    "styles.css must enable sticky header and scroll-padding-top at >= 1024px so wrapped 768px headers never obscure focus"
  );
  assert.match(
    stylesCss,
    /@media\s*\(max-width:\s*767px\),\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.footer-links a[\s\S]*?\.bp-toc-link[\s\S]*?min-height:\s*(?:44px|2\.75rem)/i,
    "styles.css missing 44px / 2.75rem touch target floor including footer and blueprint TOC links"
  );
  assert.match(
    stylesCss,
    /@media\s*\(max-width:\s*767px\),\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\.date-stepper-input,\s*\.field-control,\s*\.import-textarea\s*\{[^}]*font-size:\s*1rem/i,
    "styles.css must set mobile form controls to font-size: 1rem (16px) to prevent iOS Safari focus zoom"
  );
  assert.match(
    stylesCss,
    /\.bp-md-body\s*>\s*\.bp-md-h2:first-child\s*\{[^}]*border-top:\s*none/i,
    "styles.css must suppress double horizontal rule on first .bp-md-h2"
  );
  assert.doesNotMatch(stylesCss, /\.conflict-box--ok\b/, "styles.css should not keep dead .conflict-box--ok rules");
  assert.match(
    stylesCss,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)/,
    "styles.css missing prefers-reduced-motion rule"
  );
  assert.match(
    stylesCss,
    /@media\s*\(forced-colors:\s*active\)/,
    "styles.css missing forced-colors rule"
  );
  assert.doesNotMatch(
    stylesCss,
    /@import\s+url\(["']?https?:\/\//i,
    "styles.css must not import external CDN stylesheets"
  );
});

test("src/app.mjs, src/blueprints-viewer.mjs, and src/storage.mjs enforce Light-Only isolation, FileReader size cap pre-check, and reduced-motion scroll guard", () => {
  const appJs = readUtf8(path.join(SRC_DIR, "app.mjs"));
  const viewerJs = readUtf8(path.join(SRC_DIR, "blueprints-viewer.mjs"));
  const storageJs = readUtf8(path.join(SRC_DIR, "storage.mjs"));

  // Light-Only Cool Grey & Moss isolation: no Obsidian tokens, no riftspec-v3-theme access
  for (const [label, src] of [
    ["app.mjs", appJs],
    ["blueprints-viewer.mjs", viewerJs],
    ["storage.mjs", storageJs],
  ]) {
    assert.doesNotMatch(src, /obsidian-(?:dark|light)/i, `${label} must not reference Obsidian theme tokens`);
    assert.doesNotMatch(src, /riftspec-v3-theme/i, `${label} must not reference riftspec-v3-theme`);
  }

  // File size cap check before FileReader.readAsText
  assert.match(
    appJs,
    /if\s*\(file\.size\s*>\s*MAX_IMPORT_BYTES\)[\s\S]*?reader\.readAsText\(file\)/,
    "app.mjs must pre-check file.size > MAX_IMPORT_BYTES before FileReader.readAsText"
  );

  // Reduced-motion scrollIntoView guard
  assert.match(
    appJs,
    /prefers-reduced-motion:\s*reduce[\s\S]{0,180}scrollIntoView\(\{\s*behavior:\s*prefersReducedMotion\s*\?\s*"auto"\s*:\s*"smooth"/,
    "app.mjs must respect prefers-reduced-motion on scrollIntoView"
  );
});

test("src/app.mjs imports cleanly in Node without DOM and exports pure workstation helpers", async () => {
  const appMod = await import("../src/app.mjs");

  assert.equal(appMod.THEME_NAME, "moss-light");
  assert.equal(typeof appMod.sanitizeTelHref, "function");
  assert.equal(typeof appMod.isSafePhoneHref, "function");
  assert.equal(typeof appMod.buildBackupFilename, "function");
  assert.equal(typeof appMod.formatCurrencyUsd, "function");
  assert.equal(typeof appMod.formatTimeRange, "function");
  assert.equal(typeof appMod.formatDisplayDate, "function");
  assert.equal(typeof appMod.filterQueueForView, "function");

  // Phone sanitization & safety check
  assert.equal(appMod.sanitizeTelHref("(555) 234-8812"), "tel:+15552348812");
  assert.equal(appMod.sanitizeTelHref("+1 (555) 234-8812"), "tel:+15552348812");
  assert.equal(appMod.sanitizeTelHref("234-8812"), "tel:2348812");
  assert.equal(appMod.sanitizeTelHref("javascript:alert(1)"), null);
  assert.equal(appMod.sanitizeTelHref("555-12"), null);
  assert.equal(appMod.sanitizeTelHref(""), null);

  assert.equal(appMod.isSafePhoneHref("tel:+15552348812"), true);
  assert.equal(appMod.isSafePhoneHref("tel:2348812"), true);
  assert.equal(appMod.isSafePhoneHref("javascript:alert(1)"), false);
  assert.equal(appMod.isSafePhoneHref("tel:123"), false);

  // Backup filename formatting
  assert.equal(appMod.buildBackupFilename("2026-12-18"), "quickbay-backup-2026-12-18.json");
  assert.equal(
    appMod.buildBackupFilename(new Date("2026-12-18T12:00:00.000Z")),
    "quickbay-backup-2026-12-18.json"
  );

  // Currency & time range formatting
  assert.equal(appMod.formatCurrencyUsd(89), "$89");
  assert.equal(appMod.formatCurrencyUsd(1240), "$1,240");
  assert.equal(appMod.formatTimeRange(570, 30), "9:30 AM – 10:00 AM");
});

test("shared src/dom.mjs exports el and sanitizeTelHref and is imported by both app.mjs and blueprints-viewer.mjs", async () => {
  const domMod = await import("../src/dom.mjs");
  const appJs = readUtf8(path.join(SRC_DIR, "app.mjs"));
  const viewerJs = readUtf8(path.join(SRC_DIR, "blueprints-viewer.mjs"));

  assert.equal(typeof domMod.el, "function");
  assert.equal(typeof domMod.sanitizeTelHref, "function");
  assert.equal(typeof domMod.isSafePhoneHref, "function");
  assert.match(appJs, /from\s+["']\.\/dom\.mjs["']/);
  assert.match(viewerJs, /from\s+["']\.\/dom\.mjs["']/);
  assert.doesNotMatch(appJs, /\bfunction\s+el\s*\(/, "app.mjs should import shared el() from ./dom.mjs");
  assert.doesNotMatch(viewerJs, /\bfunction\s+el\s*\(/, "blueprints-viewer.mjs should import shared el() from ./dom.mjs");
});

test("applySuggestedOpenSlot captures slot before evaluateConflict clears suggestedOpenSlot (P0 crash regression)", async () => {
  const appMod = await import("../src/app.mjs");
  let suggestedOpenSlot = { date: "2026-12-18", bayId: "bay-1", startMin: 645 };
  let appliedDate = null;
  let appliedBay = null;
  let appliedStart = null;
  let announced = null;

  const ok = appMod.applySuggestedOpenSlot(suggestedOpenSlot, {
    setDate: (d) => {
      appliedDate = d;
    },
    setBay: (b) => {
      appliedBay = b;
    },
    syncStart: (m) => {
      appliedStart = m;
    },
    evaluateConflict: () => {
      // Mirrors evaluateDialogConflict() clearing suggestedOpenSlot once conflict resolves
      suggestedOpenSlot = null;
    },
    announce: (msg) => {
      announced = msg;
    },
  });

  assert.equal(ok, true);
  assert.equal(suggestedOpenSlot, null);
  assert.equal(appliedDate, "2026-12-18");
  assert.equal(appliedBay, "bay-1");
  assert.equal(appliedStart, 645);
  assert.equal(announced, "Selected next open slot in Bay 1 at 10:45 AM.");
  assert.equal(appMod.applySuggestedOpenSlot(null, {}), false);
});

test("queue status tablist enforces roving tabindex and Arrow/Home/End keyboard navigation", async () => {
  const appMod = await import("../src/app.mjs");
  const appJs = readUtf8(path.join(SRC_DIR, "app.mjs"));

  assert.equal(appMod.resolveRovingTabIndex(0, "ArrowRight", 7), 1);
  assert.equal(appMod.resolveRovingTabIndex(6, "ArrowRight", 7), 0);
  assert.equal(appMod.resolveRovingTabIndex(0, "ArrowLeft", 7), 6);
  assert.equal(appMod.resolveRovingTabIndex(3, "Home", 7), 0);
  assert.equal(appMod.resolveRovingTabIndex(3, "End", 7), 6);
  assert.equal(appMod.resolveRovingTabIndex(3, "Enter", 7), null);

  assert.match(appJs, /tabindex:\s*isSelected\s*\?\s*"0"\s*:\s*"-1"/, "status tabs must use roving tabindex");
  assert.match(appJs, /resolveRovingTabIndex\(idx,\s*ev\.key,\s*STATUS_TABS\.length\)/, "status tabs must handle Arrow/Home/End");
  assert.match(appJs, /getElementById\(`status-tab-\$\{nextTab\.id\}`\)\?\.focus/, "status tabs must restore keyboard focus after switching");
});

test("3-Layer Blueprint Explorer page and parser resolve all 6 live QuickBay Markdown blueprints including nested lists without innerHTML", async () => {
  const viewerHtml = readUtf8(BLUEPRINTS_HTML_PATH);
  const viewerJs = readUtf8(path.join(SRC_DIR, "blueprints-viewer.mjs"));
  const viewerMod = await import("../src/blueprints-viewer.mjs");

  assert.match(viewerHtml, /src="\.\/src\/blueprints-viewer\.mjs"/i);
  assert.match(viewerHtml, /href="\.\/"/i, "blueprints.html must link back to ./");
  assert.match(viewerHtml, /id="bp-panel"[^>]*aria-labelledby="tab-vision"/i, "#bp-panel must declare initial aria-labelledby");
  assert.match(viewerJs, /panelEl\.setAttribute\("aria-labelledby",\s*`tab-\$\{doc\.id\}`\)/, "blueprints-viewer.mjs must update #bp-panel aria-labelledby");
  assert.equal(viewerMod.BLUEPRINT_DOCS.length, 7);

  const expectedIds = ["vision", "structure", "catalog", "scheduler", "storage", "ui", "published"];
  assert.deepEqual(
    viewerMod.BLUEPRINT_DOCS.map((d) => d.id),
    expectedIds
  );

  for (const doc of viewerMod.BLUEPRINT_DOCS) {
    const absPath = path.resolve(DEMO_ROOT, doc.path);
    assert.equal(fs.existsSync(absPath), true, `Missing blueprint file ${doc.path}`);
    const parsed = viewerMod.parseBlueprintMarkdown(readUtf8(absPath));
    assert.ok(parsed.headings.length >= 2, `Expected headings in ${doc.filename}`);
    assert.ok(parsed.blocks.length >= 5, `Expected parsed blocks in ${doc.filename}`);
  }

  // Regression: Layer 3 blueprints with indented sub-lists must preserve nested <ol> hierarchy instead of flattening
  const catalogParsed = viewerMod.parseBlueprintMarkdown(
    readUtf8(path.join(DEMO_ROOT, "docs", "blueprints", "rsb-detail-catalog.md"))
  );
  const catalogFirstOl = catalogParsed.blocks.find((b) => b.type === "ol");
  assert.ok(catalogFirstOl, "Expected Concepts ordered list in rsb-detail-catalog.md");
  assert.deepEqual(
    catalogFirstOl.items.map((item) => item.num),
    ["1", "2", "3", "4", "5"]
  );
  assert.equal(catalogFirstOl.items[0].children.length, 1);
  assert.equal(catalogFirstOl.items[0].children[0].type, "ol");
  assert.equal(catalogFirstOl.items[0].children[0].items.length, 3);
  assert.equal(catalogFirstOl.items[1].children.length, 1);
  assert.equal(catalogFirstOl.items[1].children[0].items.length, 5);

  const schedulerParsed = viewerMod.parseBlueprintMarkdown(
    readUtf8(path.join(DEMO_ROOT, "docs", "blueprints", "rsb-detail-scheduler.md"))
  );
  const schedulerFirstOl = schedulerParsed.blocks.find((b) => b.type === "ol");
  assert.equal(schedulerFirstOl.items.length, 8);
  assert.equal(schedulerFirstOl.items[1].children[0].items.length, 3);
  assert.equal(schedulerFirstOl.items[2].children[0].items.length, 7);
});
