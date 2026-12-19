import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(DEMO_ROOT, "src");
const INDEX_PATH = path.join(DEMO_ROOT, "index.html");
const THEME_PATH = path.join(DEMO_ROOT, "theme.css");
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

test("index.html includes semantic landmarks, 3-section nav, skip link, live announcer, and native dialogs", () => {
  const html = readUtf8(INDEX_PATH);

  assert.match(html, /<!doctype html>/i, "Missing HTML5 doctype");
  assert.match(html, /<html\b[^>]*\blang="en"/i, 'Missing lang="en" on <html>');
  assert.match(html, /<a\b[^>]*href="#main"[^>]*class="[^"]*skip-link/i, "Missing skip-to-main link");
  assert.match(html, /<header\b/i, "Missing <header> landmark");
  assert.match(html, /<nav\b[^>]*aria-label=/i, "Missing labeled <nav> landmark");
  assert.match(html, /<main\b[^>]*id="main"/i, 'Missing <main id="main"> landmark');
  assert.match(html, /<footer\b/i, "Missing <footer> landmark");
  assert.match(
    html,
    /id="live-announcer"[^>]*aria-live="polite"|aria-live="polite"[^>]*id="live-announcer"/i,
    "Missing #live-announcer polite live region"
  );
  assert.match(html, /<dialog\b[^>]*id="reset-dialog"/i, 'Missing native <dialog id="reset-dialog">');
  assert.match(html, /<dialog\b[^>]*id="import-dialog"/i, 'Missing native <dialog id="import-dialog">');
  assert.doesNotMatch(html, /data-theme-toggle/i, "Light-only Conway demo should not render a theme toggle");

  // v0.2.0 3-section nav (#picker, #directory, #saved) with zero legacy itinerary builder sections
  assert.match(html, /<a\b[^>]*href="#picker"[^>]*>Random Picker<\/a>/i, "Missing Random Picker nav link");
  assert.match(html, /<a\b[^>]*href="#directory"[^>]*>Directory<\/a>/i, "Missing Directory nav link");
  assert.match(html, /<a\b[^>]*href="#saved"[^>]*>Saved &amp; Data<\/a>/i, "Missing Saved & Data nav link");
  assert.match(html, /<section\b[^>]*id="picker"/i, 'Missing <section id="picker">');
  assert.match(html, /<section\b[^>]*id="directory"/i, 'Missing <section id="directory">');
  assert.match(html, /<section\b[^>]*id="saved"/i, 'Missing <section id="saved">');
  assert.doesNotMatch(html, /id="itinerary"|id="quick-pick"|saved-itineraries/i, "Legacy itinerary UI should be removed");
});

test("index.html uses relative ./ asset paths with zero CDN or root-anchored /assets/ pulls", () => {
  const html = readUtf8(INDEX_PATH);

  assert.match(html, /<link\b[^>]*href="\.\/theme\.css"/i, "Missing relative ./theme.css link");
  assert.match(html, /<link\b[^>]*href="\.\/styles\.css"/i, "Missing relative ./styles.css link");
  assert.match(
    html,
    /<script\b[^>]*type="module"[^>]*src="\.\/src\/app\.mjs"/i,
    "Missing relative ./src/app.mjs module script"
  );

  // Zero root-anchored /assets/ or CDN links
  assert.doesNotMatch(html, /(?:href|src)=["']\/assets\//i, "Root-anchored /assets/ path found");
  assert.doesNotMatch(
    html,
    /https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.tailwindcss\.com)/i,
    "External CDN URL found in index.html"
  );
  // Zero external script src attributes
  assert.doesNotMatch(
    html,
    /<script\b[^>]*\bsrc=["']https?:\/\//i,
    "External script src URL found in index.html"
  );
});

test("index.html locks daylight obsidian-light on <html> with a scoped dark scenic hero", () => {
  const html = readUtf8(INDEX_PATH);
  const headMatch = html.match(/<head>([\s\S]*?)<\/head>/i);
  assert.ok(headMatch, "Missing <head> section");
  const head = headMatch[1];

  assert.match(html, /<html\b[^>]*data-theme="obsidian-light"/i, "<html> must lock data-theme=\"obsidian-light\"");
  assert.match(head, /<meta\b[^>]*name="theme-color"[^>]*content="#ffffff"/i, "Missing light #ffffff theme-color meta tag");
  assert.match(
    html,
    /<section\b[^>]*class="[^"]*hero-stage[^"]*"[^>]*data-theme="obsidian-dark"/i,
    "Scenic dark hero section must scope data-theme=\"obsidian-dark\""
  );
});

test("index.html includes showcase links back to riftspec.com, governing blueprint docs, and operational disclaimer", () => {
  const html = readUtf8(INDEX_PATH);

  assert.match(html, /href="https:\/\/riftspec\.com\/"/i, "Missing https://riftspec.com/ link");
  assert.match(
    html,
    /href="\.\/docs\/blueprints\/rsb-vision\.md"/i,
    "Missing relative ./docs/blueprints/rsb-vision.md link"
  );
  assert.match(
    html,
    /href="\.\/README\.md"/i,
    "Missing relative ./README.md link"
  );
  assert.match(
    html,
    /Hours, phone numbers, and ratings verified 2026-12-18/i,
    "Footer must include operational disclaimer with verified date"
  );
});

test("all src/*.mjs modules contain zero XSS HTML injection sinks or dynamic code execution", () => {
  const modules = listSrcModules();
  assert.ok(modules.length >= 4, "Expected catalog, planner, storage, and app modules");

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

test("theme.css and styles.css enforce focus-visible, reduced-motion, forced-colors, and 44px mobile touch targets", () => {
  const themeCss = readUtf8(THEME_PATH);
  const stylesCss = readUtf8(STYLES_PATH);

  assert.match(themeCss, /\[data-theme="obsidian-dark"\]/, "theme.css missing obsidian-dark");
  assert.match(themeCss, /\[data-theme="obsidian-light"\]/, "theme.css missing obsidian-light");
  assert.match(
    themeCss,
    /@media\s*\(prefers-color-scheme:\s*light\)/,
    "theme.css missing no-JS prefers-color-scheme: light fallback"
  );

  assert.match(stylesCss, /:focus-visible/, "styles.css missing :focus-visible rule");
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
  assert.match(
    stylesCss,
    /min-height:\s*(?:44px|2\.75rem)/,
    "styles.css missing 44px / 2.75rem touch target floor"
  );
  assert.doesNotMatch(
    stylesCss,
    /@import\s+url\(["']?https?:\/\//i,
    "styles.css must not import external CDN stylesheets"
  );
});

test("src/app.mjs imports cleanly in Node without DOM and exports pure v0.2.0 UI helpers", async () => {
  const appModule = await import("../src/app.mjs");

  assert.equal(typeof appModule.resolveObsidianTheme, "function");
  assert.equal(typeof appModule.isSafeHttpsUrl, "function");
  assert.equal(typeof appModule.isSafeLocalImageSrc, "function");
  assert.equal(typeof appModule.formatTelHref, "function");
  assert.equal(typeof appModule.buildDirectionsUrl, "function");
  assert.equal(typeof appModule.formatShortRatingSource, "function");
  assert.equal(typeof appModule.parseHoursSchedule, "function");
  assert.equal(typeof appModule.buildBackupFilename, "function");

  // Theme resolution (light-only visitor guide)
  assert.equal(appModule.resolveObsidianTheme("dark", true), "obsidian-light");
  assert.equal(appModule.resolveObsidianTheme("light", false), "obsidian-light");
  assert.equal(appModule.resolveObsidianTheme("system", true), "obsidian-light");
  assert.equal(appModule.resolveObsidianTheme("system", false), "obsidian-light");

  // Safe URL checks
  assert.equal(appModule.isSafeHttpsUrl("https://roundmountaincoffee.com/"), true);
  assert.equal(appModule.isSafeHttpsUrl("http://example.com/"), false);
  assert.equal(appModule.isSafeHttpsUrl("javascript:alert(1)"), false);
  assert.equal(appModule.isSafeHttpsUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(appModule.isSafeHttpsUrl(""), false);
  assert.equal(appModule.isSafeHttpsUrl(null), false);

  // Sanitized tel: href formatting
  assert.equal(appModule.formatTelHref("(501) 327-2227"), "tel:+15013272227");
  assert.equal(appModule.formatTelHref("+1 (501) 327-2227"), "tel:+15013272227");
  assert.equal(appModule.formatTelHref("1-501-327-2227"), "tel:+15013272227");
  assert.equal(appModule.formatTelHref("327-2227"), "tel:3272227");
  assert.equal(appModule.formatTelHref(""), null);
  assert.equal(appModule.formatTelHref("javascript:alert(1)"), null);
  assert.equal(appModule.formatTelHref("501-12"), null);
  assert.equal(appModule.formatTelHref(null), null);

  // Zero-API Google Maps directions link builder
  assert.equal(
    appModule.buildDirectionsUrl({
      name: "Round Mountain Coffee",
      address: "2850 Prince St, Ste 3, Conway, AR 72034",
    }),
    "https://www.google.com/maps/search/?api=1&query=Round%20Mountain%20Coffee%2C%202850%20Prince%20St%2C%20Ste%203%2C%20Conway%2C%20AR%2072034"
  );
  assert.equal(appModule.buildDirectionsUrl({ name: "", address: "123 Main" }), null);
  assert.equal(appModule.buildDirectionsUrl(null), null);

  // Concise rating source extraction
  assert.equal(appModule.formatShortRatingSource("Google via joe.coffee (440+ reviews)"), "Google");
  assert.equal(appModule.formatShortRatingSource("UDisc (4.5 for 18-hole disc golf) & Google"), "UDisc");
  assert.equal(appModule.formatShortRatingSource("ShowMeLocal"), "ShowMeLocal");

  // Backup filename formatting
  const fixedDate = new Date("2026-12-18T12:00:00.000Z");
  assert.equal(appModule.buildBackupFilename(fixedDate), "explore-conway-backup-2026-12-18.json");
});

test("v0.2.0 Random Category Picker and rich business listing card contracts", () => {
  const html = readUtf8(INDEX_PATH);
  const stylesCss = readUtf8(STYLES_PATH);
  const appJs = readUtf8(path.join(SRC_DIR, "app.mjs"));

  // Random Category Picker two-tier chips + controls
  assert.match(html, /id="picker-group-chips"/, "Missing #picker-group-chips container");
  assert.match(html, /id="picker-category-chips"/, "Missing #picker-category-chips container");
  assert.match(html, /id="picker-spin-btn"/, "Missing #picker-spin-btn primary button");
  assert.match(html, /id="picker-price-select"/, "Missing #picker-price-select");
  assert.match(html, /id="picker-skip-visited"/, "Missing #picker-skip-visited checkbox");
  assert.match(html, /id="picker-spotlight"/, "Missing #picker-spotlight region");

  // Directory broad + specific chips container
  assert.match(html, /id="directory-category-chips"/, "Missing #directory-category-chips container");

  // App wires pickRandomVenue + getPickerOptions and renders structured .venue-details (hours list + contact + action links)
  assert.match(appJs, /pickRandomVenue/, "src/app.mjs must use pickRandomVenue");
  assert.match(appJs, /getPickerOptions/, "src/app.mjs must use getPickerOptions");
  assert.match(appJs, /el\("div",\s*\{\s*className:\s*"venue-details"\s*\}/, 'src/app.mjs must render <div class="venue-details">');
  assert.match(appJs, /className:\s*"hours-list"/, 'src/app.mjs must render <ul class="hours-list">');
  assert.match(appJs, /venue-action-link--menu/, "src/app.mjs must style Menu action link with .venue-action-link--menu");
  assert.match(appJs, /Menu ↗/, "src/app.mjs must render Menu link");
  assert.match(appJs, /Directions ↗/, "src/app.mjs must render Directions link");
  assert.match(appJs, /Website ↗/, "src/app.mjs must render Website link");
  assert.match(appJs, /pickAnotherBtn\.focus\(\{\s*preventScroll:\s*true\s*\}\)/, "Pick Another must preserve focus without scrolling");
  assert.doesNotMatch(
    appJs,
    /generateItinerary|savedItineraries|ITINERARY_SLOTS|pickQuickVenue/,
    "src/app.mjs must not reference removed v0.1 itinerary APIs"
  );

  // CSS styles structured .venue-details, .hours-list, and .venue-action-link--menu
  assert.match(stylesCss, /\.venue-details\s*\{/, "styles.css must style .venue-details");
  assert.match(stylesCss, /\.hours-list\s*\{/, "styles.css must style .hours-list");
  assert.match(stylesCss, /\.venue-action-link--menu\s*\{/, "styles.css must style .venue-action-link--menu");
  assert.match(stylesCss, /\.venue-detail-row\s*\{/, "styles.css must style .venue-detail-row");
});

test("parseHoursSchedule cleanly parses all 32 Conway venues, Closed rows, notes, and isToday (including wrap-around ranges)", async () => {
  const { parseHoursSchedule } = await import("../src/app.mjs");
  const catalog = JSON.parse(readUtf8(path.join(DEMO_ROOT, "data", "venues.json")));

  // Empty / invalid inputs
  assert.deepEqual(parseHoursSchedule(""), { rows: [], notes: [] });
  assert.deepEqual(parseHoursSchedule("   "), { rows: [], notes: [] });
  assert.deepEqual(parseHoursSchedule(null), { rows: [], notes: [] });

  // Every single one of the 32 venues parses cleanly with >= 1 non-empty row and zero dropped segments
  for (const venue of catalog.venues) {
    const rawSegments = venue.hours
      .split(/\s*·\s*|\s*,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    const parsed = parseHoursSchedule(venue.hours, 3); // Wednesday
    assert.ok(parsed.rows.length >= 1, `expected >= 1 hours row for ${venue.id}`);
    assert.equal(
      parsed.rows.length + parsed.notes.length,
      rawSegments.length,
      `dropped segment on ${venue.id}: "${venue.hours}"`
    );
    for (const row of parsed.rows) {
      assert.ok(row.days.trim().length > 0, `blank days on ${venue.id}`);
      assert.ok(row.time.trim().length > 0, `blank time on ${venue.id}`);
      assert.equal(typeof row.closed, "boolean");
      assert.equal(typeof row.isToday, "boolean");
      if (row.closed) {
        assert.equal(row.time, "Closed");
      }
    }
  }

  // Exact checks on Closed rows and notes
  const docs = parseHoursSchedule("Mon–Fri 7am–5pm, Sat 8am–5pm · Closed Sun", 0); // Sunday
  assert.deepEqual(docs, {
    rows: [
      { days: "Mon–Fri", time: "7am–5pm", closed: false, isToday: false },
      { days: "Sat", time: "8am–5pm", closed: false, isToday: false },
      { days: "Sun", time: "Closed", closed: true, isToday: true },
    ],
    notes: [],
  });

  // Wrap-around ranges: Sun–Thu (0..4), Fri–Sun (5,6,0), Wed–Sun (3,4,5,6,0)
  const lasDeliciasSun = parseHoursSchedule("Sun–Thu 10am–9pm, Fri–Sat 10am–10pm", 0);
  assert.equal(lasDeliciasSun.rows[0].isToday, true);
  assert.equal(lasDeliciasSun.rows[1].isToday, false);

  const lasDeliciasFri = parseHoursSchedule("Sun–Thu 10am–9pm, Fri–Sat 10am–10pm", 5);
  assert.equal(lasDeliciasFri.rows[0].isToday, false);
  assert.equal(lasDeliciasFri.rows[1].isToday, true);

  const museumSat = parseHoursSchedule("Mon–Thu 9am–4pm · Closed Fri–Sun", 6);
  assert.equal(museumSat.rows[0].isToday, false);
  assert.equal(museumSat.rows[1].closed, true);
  assert.equal(museumSat.rows[1].days, "Fri–Sun");
  assert.equal(museumSat.rows[1].isToday, true);

  const museumSun = parseHoursSchedule("Mon–Thu 9am–4pm · Closed Fri–Sun", 0);
  assert.equal(museumSun.rows[1].isToday, true);

  const fiocchiSun = parseHoursSchedule("Wed–Sun 8:30am–4:30pm · Closed Mon–Tue", 0);
  assert.equal(fiocchiSun.rows[0].isToday, true);
  assert.equal(fiocchiSun.rows[1].isToday, false);

  const fiocchiMon = parseHoursSchedule("Wed–Sun 8:30am–4:30pm · Closed Mon–Tue", 1);
  assert.equal(fiocchiMon.rows[0].isToday, false);
  assert.equal(fiocchiMon.rows[1].closed, true);
  assert.equal(fiocchiMon.rows[1].isToday, true);

  // Laurel Park daily + seasonal note
  const laurel = parseHoursSchedule("Daily 6am–10pm · Splash pad seasonal 9am–8pm", 4);
  assert.deepEqual(laurel, {
    rows: [{ days: "Daily", time: "6am–10pm", closed: false, isToday: true }],
    notes: ["Splash pad seasonal 9am–8pm"],
  });

  // Reynolds Performance Hall box office prefix + trailing note
  const reynoldsWed = parseHoursSchedule(
    "Box office Mon–Fri 10am–4pm & 1 hr before events · Showtimes vary",
    3
  );
  assert.deepEqual(reynoldsWed, {
    rows: [
      {
        days: "Box office Mon–Fri",
        time: "10am–4pm & 1 hr before events",
        closed: false,
        isToday: true,
      },
    ],
    notes: ["Showtimes vary"],
  });
  const reynoldsSat = parseHoursSchedule(
    "Box office Mon–Fri 10am–4pm & 1 hr before events · Showtimes vary",
    6
  );
  assert.equal(reynoldsSat.rows[0].isToday, false);

  // Split times on Saturday
  const crossCreekSat = parseHoursSchedule(
    "Mon–Fri 11am–2pm, Sat 8am–10:30am & 11am–2pm · Closed Sun",
    6
  );
  assert.deepEqual(crossCreekSat, {
    rows: [
      { days: "Mon–Fri", time: "11am–2pm", closed: false, isToday: false },
      { days: "Sat", time: "8am–10:30am & 11am–2pm", closed: false, isToday: true },
      { days: "Sun", time: "Closed", closed: true, isToday: false },
    ],
    notes: [],
  });
});

test("Stage 4 regression contracts: [hidden], inline SVG favicon, SVG toggleAttribute, and reduced-motion scrollIntoView", () => {
  const html = readUtf8(INDEX_PATH);
  const stylesCss = readUtf8(STYLES_PATH);
  const appJs = readUtf8(path.join(SRC_DIR, "app.mjs"));

  // Explicit [hidden] display: none !important safeguard + mobile static header + desktop scroll offset
  assert.match(
    stylesCss,
    /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/i,
    "styles.css must explicitly enforce [hidden] { display: none !important; }"
  );
  assert.match(
    stylesCss,
    /\.site-header\s*\{[^}]*position:\s*static/i,
    "styles.css must keep .site-header static on narrow mobile viewports (< 768px)"
  );
  assert.match(
    stylesCss,
    /@media\s*\(min-width:\s*768px\)\s*\{[\s\S]*?scroll-padding-top:\s*6rem[\s\S]*?\.site-header\s*\{[^}]*position:\s*sticky/i,
    "styles.css must enable sticky header and >= 6rem scroll-padding-top at >= 768px"
  );

  // Offline inline SVG data-URI favicon (prevents /favicon.ico 404s)
  assert.match(
    html,
    /<link\b[^>]*rel="icon"[^>]*type="image\/svg\+xml"[^>]*href="data:image\/svg\+xml,/i,
    "index.html must include an inline SVG data-URI favicon"
  );

  // SVG icon visibility must use toggleAttribute("hidden", ...) instead of HTMLElement .hidden
  // Daylight light-mode lock: app.mjs always applies obsidian-light with zero SVG theme-toggle code
  assert.match(
    appJs,
    /document\.documentElement\.setAttribute\("data-theme",\s*LIGHT_THEME\)/,
    "src/app.mjs must lock data-theme to LIGHT_THEME"
  );
  assert.doesNotMatch(
    appJs,
    /(?:sunIcon|moonIcon)\.hidden\s*=/,
    "src/app.mjs must not assign .hidden directly on SVG elements"
  );

  // scrollIntoView must respect prefers-reduced-motion: reduce
  assert.match(
    appJs,
    /prefers-reduced-motion:\s*reduce[\s\S]{0,160}scrollIntoView\(\{\s*behavior:\s*prefersReducedMotion\s*\?\s*"auto"\s*:\s*"smooth"/,
    "src/app.mjs must guard scrollIntoView smooth behavior with prefers-reduced-motion: reduce"
  );

  // Import file handler must pre-check file.size > MAX_IMPORT_BYTES before FileReader.readAsText
  assert.match(
    appJs,
    /if\s*\(file\.size\s*>\s*MAX_IMPORT_BYTES\)[\s\S]*?reader\.readAsText\(file\)/,
    "src/app.mjs must reject oversized backup files before calling FileReader.readAsText"
  );
});

test("Hybrid local WebP media contract: 16:9 media header, photo-only badge/credit, and on-disk assets", async () => {
  const stylesCss = readUtf8(STYLES_PATH);
  const appJs = readUtf8(path.join(SRC_DIR, "app.mjs"));
  const appModule = await import("../src/app.mjs");

  assert.equal(typeof appModule.isSafeLocalImageSrc, "function");
  assert.equal(appModule.isSafeLocalImageSrc("./assets/images/cat-dining.webp"), true);
  assert.equal(appModule.isSafeLocalImageSrc("./assets/images/venue-stobys-restaurant.webp"), true);
  assert.equal(appModule.isSafeLocalImageSrc("https://example.com/a.webp"), false);
  assert.equal(appModule.isSafeLocalImageSrc("/assets/images/cat-dining.webp"), false);
  assert.equal(appModule.isSafeLocalImageSrc("./assets/images/../escape.webp"), false);
  assert.equal(appModule.isSafeLocalImageSrc("./assets/images/cat-dining.png"), false);

  // App renders 800x450 lazy async <img> inside <figure class="venue-media"> with photo-only pill & credit
  assert.match(appJs, /className:\s*spotlight\s*\?\s*"venue-media venue-media--spotlight"\s*:\s*"venue-media"/);
  assert.match(appJs, /width:\s*"800"/);
  assert.match(appJs, /height:\s*"450"/);
  assert.match(appJs, /loading:\s*"lazy"/);
  assert.match(appJs, /decoding:\s*"async"/);
  assert.match(appJs, /Photo · Conway, AR/);
  assert.match(appJs, /className:\s*"venue-credit-link"[\s\S]*?target:\s*"_blank"[\s\S]*?rel:\s*"noopener noreferrer"/);

  // CSS defines crisp 16:9 aspect-ratio, object-fit: cover, figure margin reset, and photo pill
  assert.match(stylesCss, /figure\s*\{[^}]*margin:\s*0/i);
  assert.match(stylesCss, /\.venue-media-frame\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/i);
  assert.match(stylesCss, /\.venue-media-img\s*\{[^}]*object-fit:\s*cover/i);
  assert.match(stylesCss, /\.venue-photo-pill\s*\{/);

  // Every venue.image.src resolves to an existing non-empty local .webp file
  const catalog = JSON.parse(readUtf8(path.join(DEMO_ROOT, "data", "venues.json")));
  assert.equal(catalog.venues.length, 32);
  const uniqueFiles = new Set();
  for (const venue of catalog.venues) {
    assert.equal(appModule.isSafeLocalImageSrc(venue.image?.src), true, `bad image.src on ${venue.id}`);
    const assetPath = path.resolve(DEMO_ROOT, venue.image.src);
    assert.equal(fs.existsSync(assetPath), true, `missing asset ${venue.image.src}`);
    assert.ok(fs.statSync(assetPath).size > 0, `empty asset ${venue.image.src}`);
    uniqueFiles.add(assetPath);
  }
  assert.equal(uniqueFiles.size, 13, "Expected all 13 unique local WebP assets (6 photos + 7 category illustrations) to be referenced");
});

test("3-Layer Blueprint Explorer page and parser resolve all 6 live Markdown blueprints without innerHTML", async () => {
  const viewerHtmlPath = path.join(DEMO_ROOT, "blueprints.html");
  const viewerHtml = readUtf8(viewerHtmlPath);
  const viewerMod = await import("../src/blueprints-viewer.mjs");

  assert.match(viewerHtml, /<html\b[^>]*data-theme="obsidian-light"/i);
  assert.match(viewerHtml, /data-theme="obsidian-dark"/i);
  assert.match(viewerHtml, /src="\.\/src\/blueprints-viewer\.mjs"/i);
  assert.equal(viewerMod.BLUEPRINT_DOCS.length, 7);

  for (const doc of viewerMod.BLUEPRINT_DOCS) {
    const absPath = path.resolve(DEMO_ROOT, doc.path);
    assert.equal(fs.existsSync(absPath), true, `Missing blueprint file ${doc.path}`);
    const parsed = viewerMod.parseBlueprintMarkdown(readUtf8(absPath));
    assert.ok(parsed.headings.length >= 2, `Expected headings in ${doc.filename}`);
    assert.ok(parsed.blocks.length >= 5, `Expected parsed blocks in ${doc.filename}`);
  }
});
