/**
 * QuickBay Auto Service — Zero-Dependency XSS-Safe 4-Harness Bake-Off Showcase Controller.
 * Renders the Live Builds switcher, responsive viewport preview, Track A & Track B scorecards,
 * and blind Reverse EXTRACT brief explorer strictly via document.createElement + textContent (zero innerHTML).
 */

import { el } from "./dom.mjs";
import { pushDemoEvent, wireDemoTelemetry } from "./telemetry.mjs";

export const HARNESS_IDS = Object.freeze(["agy", "kiro", "codex", "qwen"]);
export const TOP_TABS = Object.freeze(["builds", "scorecard"]);
export const VIEWPORT_MODES = Object.freeze(["desktop", "tablet", "mobile"]);

export const QUICKBAY_STORAGE_KEY = "quickbay-admin:v1";
export const HOST_THEME_KEY = "riftspec-v3-theme";
export const BAKEOFF_THEME_KEY = "quickbay-bakeoff-theme:v1";
export const HOST_BACKUP_KEY = "quickbay-bakeoff-host-backup:v1";

const EXTRACT_TAG_TONES = Object.freeze({
  "[hypothesis]": "warn",
  "[observed]": "info",
  "[contradiction]": "err",
  "[accident]": "warn",
  "[gap]": "accent",
});

const INLINE_TOKEN_RE =
  /(`[^`]+`|\*\*[^*]+\*\*|\[(?:hypothesis|observed|contradiction|accident|gap)\]|\[[^\]]+\]\([^)]+\))/g;

/**
 * Resolves an untrusted harness query param or ID to a valid harness key.
 * @param {unknown} raw
 * @returns {"agy" | "kiro" | "codex" | "qwen"}
 */
export function resolveHarnessId(raw) {
  const normalized = String(raw || "").trim().toLowerCase();
  return HARNESS_IDS.includes(normalized) ? normalized : "agy";
}

/**
 * Returns the isolated localStorage slot key for a harness build.
 * @param {unknown} harness
 * @returns {string}
 */
export function slotKey(harness) {
  return `quickbay-bakeoff-slot:v1:${resolveHarnessId(harness)}`;
}

function getSafeStorage(overrideStorage) {
  if (overrideStorage !== undefined) return overrideStorage;
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (_err) {
    return null;
  }
  return null;
}

function normalizeThemeMode(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "light" || trimmed === "obsidian-light") return "light";
  if (trimmed === "dark" || trimmed === "obsidian-dark") return "dark";
  return null;
}

function parseHostBackup(raw) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const quickbayRaw =
      typeof parsed.quickbayRaw === "string" || parsed.quickbayRaw === null ? parsed.quickbayRaw : undefined;
    const hostThemeRaw =
      typeof parsed.hostThemeRaw === "string" || parsed.hostThemeRaw === null ? parsed.hostThemeRaw : undefined;
    if (quickbayRaw === undefined || hostThemeRaw === undefined) return null;
    return { quickbayRaw, hostThemeRaw };
  } catch (_err) {
    return null;
  }
}

/**
 * Captures the host site's quickbay-admin:v1 and riftspec-v3-theme values once before any harness iframe loads.
 * If a valid backup already exists (e.g., from a prior abnormal tab close), preserves that original snapshot.
 * @param {Storage | null | undefined} [storageOverride]
 * @returns {{ quickbayRaw: string | null, hostThemeRaw: string | null } | null}
 */
export function captureHostBackup(storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (!storage || typeof storage.getItem !== "function" || typeof storage.setItem !== "function") {
    return null;
  }
  try {
    const existing = parseHostBackup(storage.getItem(HOST_BACKUP_KEY));
    if (existing) return existing;
    const snapshot = {
      quickbayRaw: storage.getItem(QUICKBAY_STORAGE_KEY),
      hostThemeRaw: storage.getItem(HOST_THEME_KEY),
    };
    storage.setItem(HOST_BACKUP_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch (_err) {
    return null;
  }
}

/**
 * Swaps localStorage["quickbay-admin:v1"] from prevHarness's isolated slot to nextHarness's isolated slot,
 * while keeping riftspec-v3-theme anchored to the captured host snapshot.
 * @param {string | null | undefined} prevHarness
 * @param {string} nextHarness
 * @param {Storage | null | undefined} [storageOverride]
 * @returns {{ ok: boolean, activeHarness: "agy" | "kiro" | "codex" | "qwen" }}
 */
export function activateHarnessStorage(prevHarness, nextHarness, storageOverride) {
  const nextId = resolveHarnessId(nextHarness);
  const storage = getSafeStorage(storageOverride);
  if (
    !storage ||
    typeof storage.getItem !== "function" ||
    typeof storage.setItem !== "function" ||
    typeof storage.removeItem !== "function"
  ) {
    return { ok: false, activeHarness: nextId };
  }
  try {
    const backup = captureHostBackup(storage);
    if (prevHarness) {
      const prevRaw = storage.getItem(QUICKBAY_STORAGE_KEY);
      if (prevRaw !== null) {
        storage.setItem(slotKey(prevHarness), prevRaw);
      } else {
        storage.removeItem(slotKey(prevHarness));
      }
    }

    if (backup) {
      if (backup.hostThemeRaw !== null) {
        storage.setItem(HOST_THEME_KEY, backup.hostThemeRaw);
      } else {
        storage.removeItem(HOST_THEME_KEY);
      }
    }

    const nextRaw = storage.getItem(slotKey(nextId));
    if (nextRaw !== null) {
      storage.setItem(QUICKBAY_STORAGE_KEY, nextRaw);
    } else {
      storage.removeItem(QUICKBAY_STORAGE_KEY);
    }
    return { ok: true, activeHarness: nextId };
  } catch (_err) {
    return { ok: false, activeHarness: nextId };
  }
}

/**
 * Saves the active harness's current quickbay-admin:v1 state into its dedicated slot,
 * restores the host's original quickbay-admin:v1 and riftspec-v3-theme snapshot, and clears HOST_BACKUP_KEY.
 * @param {string | null | undefined} activeHarness
 * @param {Storage | null | undefined} [storageOverride]
 * @returns {{ ok: boolean, restored: boolean }}
 */
export function restoreHostStorage(activeHarness, storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (
    !storage ||
    typeof storage.getItem !== "function" ||
    typeof storage.setItem !== "function" ||
    typeof storage.removeItem !== "function"
  ) {
    return { ok: false, restored: false };
  }
  try {
    if (activeHarness) {
      const currentRaw = storage.getItem(QUICKBAY_STORAGE_KEY);
      if (currentRaw !== null) {
        storage.setItem(slotKey(activeHarness), currentRaw);
      } else {
        storage.removeItem(slotKey(activeHarness));
      }
    }

    const backup = parseHostBackup(storage.getItem(HOST_BACKUP_KEY));
    if (!backup) {
      return { ok: true, restored: false };
    }

    if (backup.quickbayRaw !== null) {
      storage.setItem(QUICKBAY_STORAGE_KEY, backup.quickbayRaw);
    } else {
      storage.removeItem(QUICKBAY_STORAGE_KEY);
    }

    if (backup.hostThemeRaw !== null) {
      storage.setItem(HOST_THEME_KEY, backup.hostThemeRaw);
    } else {
      storage.removeItem(HOST_THEME_KEY);
    }

    storage.removeItem(HOST_BACKUP_KEY);
    return { ok: true, restored: true };
  } catch (_err) {
    return { ok: false, restored: false };
  }
}

/**
 * Reads bakeoff.html's theme preference strictly read-only:
 * quickbay-bakeoff-theme:v1 -> quickbay-admin:v1.theme -> riftspec-v3-theme -> "dark".
 * @param {Storage | null | undefined} [storageOverride]
 * @returns {"dark" | "light"}
 */
export function readBakeoffTheme(storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (!storage || typeof storage.getItem !== "function") return "dark";
  try {
    const dedicated = normalizeThemeMode(storage.getItem(BAKEOFF_THEME_KEY));
    if (dedicated) return dedicated;

    const backup = parseHostBackup(storage.getItem(HOST_BACKUP_KEY));
    const quickbayRaw = backup ? backup.quickbayRaw : storage.getItem(QUICKBAY_STORAGE_KEY);
    if (quickbayRaw) {
      try {
        const parsed = JSON.parse(quickbayRaw);
        const fromApp = normalizeThemeMode(parsed && parsed.theme);
        if (fromApp) return fromApp;
      } catch (_err) {
        // Ignore unparseable quickbay-admin:v1 payload
      }
    }

    const hostThemeRaw = backup ? backup.hostThemeRaw : storage.getItem(HOST_THEME_KEY);
    return normalizeThemeMode(hostThemeRaw) || "dark";
  } catch (_err) {
    return "dark";
  }
}

/**
 * Persists bakeoff.html's theme preference strictly under BAKEOFF_THEME_KEY without touching
 * quickbay-admin:v1 or riftspec-v3-theme.
 * @param {"dark" | "light"} mode
 * @param {Storage | null | undefined} [storageOverride]
 * @returns {"dark" | "light"}
 */
export function writeBakeoffTheme(mode, storageOverride) {
  const normalized = mode === "light" ? "light" : "dark";
  const storage = getSafeStorage(storageOverride);
  if (storage && typeof storage.setItem === "function") {
    try {
      storage.setItem(BAKEOFF_THEME_KEY, normalized);
    } catch (_err) {
      // Ignore private-mode/quota errors
    }
  }
  return normalized;
}

/**
 * Validates that a Markdown link destination uses an allowlisted safe scheme or relative path.
 * @param {unknown} rawHref
 * @returns {string | null}
 */
export function sanitizeMarkdownHref(rawHref) {
  if (typeof rawHref !== "string") return null;
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  if (/^(?:https?:\/\/|\.\/|\.\.\/|#)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Resolves roving-tabindex keyboard movement for horizontal tablists.
 * @param {number} currentIndex
 * @param {string} key
 * @param {number} length
 * @returns {number | null}
 */
export function resolveTabKeyIndex(currentIndex, key, length) {
  if (length <= 0) return null;
  if (key === "ArrowRight") return (currentIndex + 1) % length;
  if (key === "ArrowLeft") return (currentIndex - 1 + length) % length;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return null;
}

/**
 * Pure Markdown block parser for extracted intent briefs.
 * Supports headings (h1–h4), fenced code blocks, blockquotes, nested ordered/unordered lists,
 * pipe tables, horizontal rules, and paragraphs — zero HTML parsing.
 * @param {string} markdown
 * @returns {{ headings: Array<{id: string, level: number, text: string}>, blocks: Array<object> }}
 */
export function parseExtractMarkdown(markdown) {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const headings = [];
  const blocks = [];
  const usedIds = new Set();

  function slugify(text) {
    const base =
      text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "section";
    let slug = base;
    let n = 2;
    while (usedIds.has(slug)) {
      slug = `${base}-${n++}`;
    }
    usedIds.add(slug);
    return slug;
  }

  const parseListLine = (rawLine) => {
    const expanded = rawLine.replace(/\t/g, "  ");
    const olMatch = expanded.match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (olMatch) {
      return { type: "ol", indent: olMatch[1].length, num: olMatch[2], text: olMatch[3].trim() };
    }
    const ulMatch = expanded.match(/^(\s*)[-*]\s+(.+)$/);
    if (ulMatch) {
      return { type: "ul", indent: ulMatch[1].length, num: null, text: ulMatch[2].trim() };
    }
    return null;
  };

  let i = 0;

  const parseListBlock = (expectedType, baseIndent) => {
    const items = [];
    while (i < lines.length) {
      const parsedLine = parseListLine(lines[i]);
      if (!parsedLine) break;
      if (parsedLine.indent < baseIndent) break;
      if (parsedLine.indent > baseIndent) {
        if (items.length === 0) break;
        const childList = parseListBlock(parsedLine.type, parsedLine.indent);
        items[items.length - 1].children.push(childList);
        continue;
      }
      if (parsedLine.type !== expectedType) break;
      const item =
        expectedType === "ol"
          ? { num: parsedLine.num, text: parsedLine.text, children: [] }
          : { text: parsedLine.text, children: [] };
      items.push(item);
      i += 1;
    }
    return { type: expectedType, items };
  };

  const isTableDelimiter = (line) => /^\|[\s:-]+(?:\|[\s:-]+)+\|?$/.test(line.trim());
  const splitTableRow = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code blocks
    const fenceMatch = trimmed.match(/^```([\w-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", lang, text: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+)$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const id = slugify(text);
      if (level >= 2) {
        headings.push({ id, level, text });
      }
      blocks.push({ type: "heading", level, id, text });
      i += 1;
      continue;
    }

    // Blockquotes
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", text: quoteLines.join(" ") });
      continue;
    }

    // Lists
    const firstListLine = parseListLine(raw);
    if (firstListLine) {
      blocks.push(parseListBlock(firstListLine.type, firstListLine.indent));
      continue;
    }

    // Pipe tables
    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableDelimiter(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Paragraphs
    const paraLines = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        /^```/.test(next) ||
        /^#{1,4}\s+/.test(next) ||
        /^(?:---+|\*\*\*+)$/.test(next) ||
        next.startsWith(">") ||
        /^\d+\.\s+/.test(next) ||
        /^[-*]\s+/.test(next) ||
        next.startsWith("|")
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: "p", text: paraLines.join(" ") });
  }

  return { headings, blocks };
}

function appendInlineMarkdown(parent, text) {
  const str = String(text || "");
  let lastIndex = 0;

  for (const match of str.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      parent.appendChild(document.createTextNode(str.slice(lastIndex, idx)));
    }
    const token = match[0];

    if (token.startsWith("`") && token.endsWith("`")) {
      parent.appendChild(el("code", { className: "bp-inline-code", textContent: token.slice(1, -1) }));
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parent.appendChild(el("strong", { textContent: token.slice(2, -2) }));
    } else if (Object.prototype.hasOwnProperty.call(EXTRACT_TAG_TONES, token)) {
      const tone = EXTRACT_TAG_TONES[token];
      parent.appendChild(
        el("span", {
          className: `bo-tag bo-tag--${tone}`,
          textContent: token,
        })
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const safeHref = linkMatch ? sanitizeMarkdownHref(linkMatch[2]) : null;
      if (linkMatch && safeHref) {
        const isExternal = /^https?:\/\//i.test(safeHref);
        parent.appendChild(
          el("a", {
            href: safeHref,
            textContent: linkMatch[1],
            target: isExternal ? "_blank" : null,
            rel: isExternal ? "noopener noreferrer" : null,
          })
        );
      } else {
        parent.appendChild(document.createTextNode(token));
      }
    } else {
      parent.appendChild(document.createTextNode(token));
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < str.length) {
    parent.appendChild(document.createTextNode(str.slice(lastIndex)));
  }
}

function renderMarkdownBlocks(container, markdown) {
  const parsed = parseExtractMarkdown(markdown);
  container.replaceChildren();

  const renderList = (listBlock) => {
    const isOl = listBlock.type === "ol";
    const listEl = el(isOl ? "ol" : "ul", { className: isOl ? "bp-md-ol" : "bp-md-ul" });
    for (const item of listBlock.items) {
      const li = el("li", { className: "bp-md-li" });
      appendInlineMarkdown(li, typeof item === "string" ? item : item.text);
      if (item && Array.isArray(item.children)) {
        for (const childList of item.children) {
          li.appendChild(renderList(childList));
        }
      }
      listEl.appendChild(li);
    }
    return listEl;
  };

  for (const block of parsed.blocks) {
    if (block.type === "heading") {
      if (block.level === 1) continue;
      const tag = block.level === 2 ? "h3" : block.level === 3 ? "h4" : "h5";
      const headingNode = el(tag, {
        id: `ext-${block.id}`,
        className: `bp-md-h${block.level}`,
      });
      appendInlineMarkdown(headingNode, block.text);
      container.appendChild(headingNode);
    } else if (block.type === "p") {
      const p = el("p", { className: "bp-md-p" });
      appendInlineMarkdown(p, block.text);
      container.appendChild(p);
    } else if (block.type === "blockquote") {
      const bq = el("blockquote", { className: "bo-blockquote" });
      appendInlineMarkdown(bq, block.text);
      container.appendChild(bq);
    } else if (block.type === "code") {
      container.appendChild(
        el("pre", { className: "bp-raw-pre" }, [el("code", { textContent: block.text })])
      );
    } else if (block.type === "hr") {
      container.appendChild(el("hr", { className: "bo-hr" }));
    } else if (block.type === "table") {
      const theadRow = el("tr");
      for (const h of block.headers) {
        const th = el("th", { scope: "col" });
        appendInlineMarkdown(th, h);
        theadRow.appendChild(th);
      }
      const tbody = el("tbody");
      for (const row of block.rows) {
        const tr = el("tr");
        for (const cell of row) {
          const td = el("td");
          appendInlineMarkdown(td, cell);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      container.appendChild(
        el("div", { className: "bp-table-wrap bo-table-wrap" }, [
          el("table", { className: "bp-table" }, [el("thead", {}, [theadRow]), tbody]),
        ])
      );
    } else if (block.type === "ol" || block.type === "ul") {
      container.appendChild(renderList(block));
    }
  }
}

function initBakeoffShowcase() {
  const topTabBtns = Array.from(document.querySelectorAll("[data-top-tab]"));
  const panelBuilds = document.getElementById("bo-panel-builds");
  const panelScorecard = document.getElementById("bo-panel-scorecard");
  const loadErrorEl = document.getElementById("bo-load-error");
  const announcer = document.getElementById("live-announcer");

  const harnessPillBtns = Array.from(document.querySelectorAll("[data-harness]"));
  const viewportBtns = Array.from(document.querySelectorAll("[data-viewport]"));
  const frameStage = document.getElementById("bo-build-stage");
  const frameShell = document.getElementById("bo-frame-shell");
  const frameUrlEl = document.getElementById("bo-frame-url");
  const previewFrame = document.getElementById("bo-preview-frame");
  const openFullLink = document.getElementById("bo-open-full-link");
  const readBpLink = document.getElementById("bo-read-bp-link");

  const auditModelEl = document.getElementById("bo-audit-model");
  const auditScoreEl = document.getElementById("bo-audit-score");
  const auditTestsEl = document.getElementById("bo-audit-tests");
  const auditWcagEl = document.getElementById("bo-audit-wcag");
  const auditTimeEl = document.getElementById("bo-audit-time");
  const auditFidelityEl = document.getElementById("bo-audit-fidelity");
  const auditStrengthsEl = document.getElementById("bo-audit-strengths");
  const auditQuirksEl = document.getElementById("bo-audit-quirks");

  const trackABodyEl = document.getElementById("bo-track-a-body");
  const trackBBodyEl = document.getElementById("bo-track-b-body");

  const extractTabBtns = Array.from(document.querySelectorAll("[data-extract]"));
  const extractPanelEl = document.getElementById("bo-extract-panel");
  const extractKickerEl = document.getElementById("bo-extract-kicker");
  const extractHeadingEl = document.getElementById("bo-extract-heading");
  const extractHighlightsEl = document.getElementById("bo-extract-highlights");
  const extractContentEl = document.getElementById("bo-extract-content");
  const extractRawEl = document.getElementById("bo-extract-raw");
  const extractRawCodeEl = document.getElementById("bo-extract-raw-code");
  const extractRawLinkEl = document.getElementById("bo-extract-raw-link");
  const extractModeRenderedBtn = document.getElementById("bo-extract-mode-rendered");
  const extractModeRawBtn = document.getElementById("bo-extract-mode-raw");

  const themeToggleBtn = document.getElementById("bo-theme-toggle");
  const themeIconSun = document.getElementById("bo-theme-icon-sun");
  const themeIconMoon = document.getElementById("bo-theme-icon-moon");
  const themeLabel = document.getElementById("bo-theme-label");

  if (!panelBuilds || !panelScorecard || !previewFrame) return;

  let bakeoffTheme = readBakeoffTheme();

  function announce(msg) {
    if (!announcer) return;
    announcer.textContent = "";
    window.requestAnimationFrame(() => {
      announcer.textContent = msg;
    });
  }

  function applyTheme(mode) {
    const normalized = mode === "light" ? "light" : "dark";
    const isLight = normalized === "light";
    document.documentElement.dataset.theme = isLight ? "obsidian-light" : "obsidian-dark";
    document.documentElement.style.colorScheme = normalized;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isLight ? "#ffffff" : "#0a0e14");
    }
    if (themeIconSun) themeIconSun.toggleAttribute("hidden", isLight);
    if (themeIconMoon) themeIconMoon.toggleAttribute("hidden", !isLight);
    if (themeLabel) themeLabel.textContent = isLight ? "Dark" : "Light";
    if (themeToggleBtn) {
      themeToggleBtn.setAttribute("aria-pressed", String(isLight));
      themeToggleBtn.setAttribute("aria-label", isLight ? "Switch to dark mode" : "Switch to light mode");
    }
  }

  applyTheme(bakeoffTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
      const nextTheme = bakeoffTheme === "light" ? "dark" : "light";
      bakeoffTheme = writeBakeoffTheme(nextTheme);
      applyTheme(bakeoffTheme);
      announce(`Switched to Obsidian ${nextTheme === "light" ? "Light" : "Dark"} mode.`);
    });
  }

  let scorecard = null;
  const briefCache = new Map();
  let activeTopTab = "builds";
  let activeHarness = "agy";
  let activeViewport = "desktop";
  let activeExtract = "agy";
  let extractViewMode = "rendered";
  let mountedHarnessStorage = null;

  function getHarnessData(id) {
    if (!scorecard || !Array.isArray(scorecard.harnesses)) return null;
    return scorecard.harnesses.find((h) => h.id === id) || scorecard.harnesses[0] || null;
  }

  function mountHarnessFrame(id) {
    const normalized = resolveHarnessId(id);
    const h = getHarnessData(normalized);
    const buildUrl = h ? h.trackA.buildUrl : `./builds/${normalized}/index.html`;
    const displayName = h ? h.name : normalized.toUpperCase();

    if (mountedHarnessStorage !== normalized) {
      activateHarnessStorage(mountedHarnessStorage, normalized);
      mountedHarnessStorage = normalized;
    }

    if (previewFrame.getAttribute("src") !== buildUrl) {
      previewFrame.setAttribute("src", buildUrl);
    }
    if (frameUrlEl) {
      frameUrlEl.textContent = buildUrl;
    }
    previewFrame.setAttribute("title", `Live QuickBay build — ${displayName}`);
  }

  function unmountHarnessStorage() {
    if (mountedHarnessStorage === null) {
      restoreHostStorage(null);
      return;
    }
    restoreHostStorage(mountedHarnessStorage);
    mountedHarnessStorage = null;
  }

  function syncUrlParams() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("harness", activeHarness);
      if (activeTopTab === "scorecard") {
        url.searchParams.set("tab", "scorecard");
      } else {
        url.searchParams.delete("tab");
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, "", nextUrl);
    } catch (_err) {
      // Ignore history errors on opaque origins (e.g., file://)
    }
  }

  function selectTopTab(tabId, { announceChange = false, updateUrl = true } = {}) {
    const normalized = TOP_TABS.includes(tabId) ? tabId : "builds";
    activeTopTab = normalized;

    for (const btn of topTabBtns) {
      const isSelected = btn.dataset.topTab === normalized;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
    }

    panelBuilds.toggleAttribute("hidden", normalized !== "builds");
    panelScorecard.toggleAttribute("hidden", normalized !== "scorecard");

    if (normalized === "builds") {
      mountHarnessFrame(activeHarness);
    } else {
      unmountHarnessStorage();
      loadExtractBrief(activeExtract, { announceChange: false });
    }

    if (updateUrl) {
      syncUrlParams();
    }

    if (announceChange) {
      announce(
        normalized === "builds"
          ? "Showing Live Builds across all 4 harnesses."
          : "Showing Track A & Track B Scorecards and Reverse Extract briefs."
      );
    }
  }

  function selectViewport(mode) {
    const normalized = VIEWPORT_MODES.includes(mode) ? mode : "desktop";
    activeViewport = normalized;

    for (const btn of viewportBtns) {
      btn.setAttribute("aria-pressed", String(btn.dataset.viewport === normalized));
    }
    if (frameShell) {
      frameShell.className = `bo-frame-shell bo-frame-shell--${normalized}`;
    }
  }

  function renderAuditStrip(h) {
    if (!h) return;
    const a = h.trackA;
    if (auditModelEl) auditModelEl.textContent = `${h.name} · ${h.model}`;
    if (auditScoreEl) auditScoreEl.textContent = a.score;
    if (auditTestsEl) auditTestsEl.textContent = a.unitTestsDisplay;
    if (auditWcagEl) {
      auditWcagEl.textContent = a.wcag === "53/53" ? "53/53 Light AA" : `${a.wcag} AA`;
    }
    if (auditTimeEl) auditTimeEl.textContent = a.wallTimeNote ? `${a.wallTimeDisplay} (${a.wallTimeNote})` : a.wallTimeDisplay;
    if (auditFidelityEl) auditFidelityEl.textContent = a.fidelity;

    if (auditStrengthsEl) {
      auditStrengthsEl.replaceChildren(
        ...a.strengths.map((item) => el("li", { textContent: item }))
      );
    }
    if (auditQuirksEl) {
      auditQuirksEl.replaceChildren(
        ...a.quirks.map((item) => el("li", { textContent: item }))
      );
    }
  }

  function selectHarness(id, { announceChange = false, updateUrl = true } = {}) {
    const normalized = resolveHarnessId(id);
    activeHarness = normalized;

    for (const btn of harnessPillBtns) {
      const isSelected = btn.dataset.harness === normalized;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
    }

    if (frameStage) {
      frameStage.setAttribute("aria-labelledby", `bo-pill-${normalized}`);
    }

    const h = getHarnessData(normalized);
    const buildUrl = h ? h.trackA.buildUrl : `./builds/${normalized}/index.html`;
    const bpUrl = h ? h.trackA.blueprintsUrl : `./builds/${normalized}/blueprints.html`;
    const displayName = h ? h.name : normalized.toUpperCase();

    if (openFullLink) openFullLink.setAttribute("href", buildUrl);
    if (readBpLink) readBpLink.setAttribute("href", bpUrl);

    if (activeTopTab === "builds") {
      mountHarnessFrame(normalized);
    }

    if (h) {
      renderAuditStrip(h);
    }

    if (updateUrl) {
      syncUrlParams();
    }

    if (announceChange) {
      announce(`Loaded live QuickBay build for ${displayName}.`);
      pushDemoEvent("demo_interact", { action: `bakeoff_harness_${normalized}` });
    }
  }

  function renderScorecardTables() {
    if (!scorecard || !Array.isArray(scorecard.harnesses)) return;

    if (trackABodyEl) {
      trackABodyEl.replaceChildren();
      for (const h of scorecard.harnesses) {
        const a = h.trackA;
        const previewBtn = el("button", {
          type: "button",
          className: "btn btn--xs btn--subtle",
          textContent: "Preview",
        });
        previewBtn.addEventListener("click", () => {
          selectHarness(h.id, { announceChange: true, updateUrl: true });
          selectTopTab("builds", { announceChange: false, updateUrl: true });
          document.getElementById(`bo-pill-${h.id}`)?.focus({ preventScroll: true });
        });

        trackABodyEl.appendChild(
          el("tr", {}, [
            el("td", {}, [
              el("div", { className: "cell-primary", textContent: h.name }),
              el("div", { className: "cell-sub", textContent: h.runtime }),
            ]),
            el("td", {}, [
              el("div", { className: "cell-primary", textContent: h.model }),
              el("div", { className: "cell-sub", textContent: a.takeaway }),
            ]),
            el("td", { className: "tabular-nums" }, [
              el("div", { className: "cell-primary", textContent: a.wallTimeDisplay }),
              a.wallTimeNote ? el("div", { className: "cell-sub", textContent: a.wallTimeNote }) : null,
            ]),
            el("td", { className: "tabular-nums" }, [
              el("span", { className: "status-badge status-badge--ready" }, [
                el("span", { className: "status-dot", "aria-hidden": "true" }),
                a.score,
              ]),
            ]),
            el("td", { className: "tabular-nums", textContent: a.unitTestsDisplay }),
            el("td", { textContent: a.fidelity }),
            el("td", {}, [
              el("span", { className: "status-badge status-badge--open", textContent: a.verdict }),
            ]),
            el("td", {}, [
              el("div", { className: "table-actions" }, [
                previewBtn,
                el("a", {
                  href: a.buildUrl,
                  className: "btn btn--xs btn--ghost",
                  target: "_blank",
                  rel: "noopener noreferrer",
                  textContent: "Open ↗",
                }),
              ]),
            ]),
          ])
        );
      }
    }

    if (trackBBodyEl) {
      trackBBodyEl.replaceChildren();
      for (const h of scorecard.harnesses) {
        const b = h.trackB;
        const readBtn = el("button", {
          type: "button",
          className: "btn btn--xs btn--subtle",
          textContent: "Read brief",
        });
        readBtn.addEventListener("click", () => {
          loadExtractBrief(h.id, { announceChange: true });
          const targetTab = document.getElementById(`bo-extract-tab-${h.id}`);
          if (targetTab) {
            const prefersReducedMotion = Boolean(
              window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
            );
            targetTab.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
            targetTab.focus({ preventScroll: true });
          }
        });

        trackBBodyEl.appendChild(
          el("tr", {}, [
            el("td", {}, [
              el("div", { className: "cell-primary", textContent: h.name }),
              el("div", { className: "cell-sub", textContent: `${b.triageRows} triage rows` }),
            ]),
            el("td", { className: "tabular-nums", textContent: b.wallTimeDisplay }),
            el("td", {}, [
              el("span", { className: "status-badge status-badge--ready", textContent: b.extractLint }),
            ]),
            el("td", { className: "tabular-nums", textContent: b.citationsDisplay }),
            el("td", { className: "tabular-nums" }, [
              el("div", { className: "cell-primary", textContent: b.recall }),
              el("div", { className: "cell-sub", textContent: b.recallDetail }),
            ]),
            el("td", { className: "tabular-nums cell-primary", textContent: b.rubric }),
            el("td", {}, [
              el("span", { className: "status-badge status-badge--open", textContent: b.verdict }),
            ]),
            el("td", {}, [
              el("div", { className: "table-actions" }, [
                readBtn,
                el("a", {
                  href: b.briefUrl,
                  className: "btn btn--xs btn--ghost",
                  target: "_blank",
                  rel: "noopener noreferrer",
                  textContent: "Raw .md ↗",
                }),
              ]),
            ]),
          ])
        );
      }
    }
  }

  function syncExtractMode() {
    if (extractModeRenderedBtn) {
      extractModeRenderedBtn.setAttribute("aria-pressed", String(extractViewMode === "rendered"));
    }
    if (extractModeRawBtn) {
      extractModeRawBtn.setAttribute("aria-pressed", String(extractViewMode === "raw"));
    }
    if (extractContentEl) {
      extractContentEl.toggleAttribute("hidden", extractViewMode !== "rendered");
    }
    if (extractRawEl) {
      extractRawEl.toggleAttribute("hidden", extractViewMode !== "raw");
    }
  }

  async function loadExtractBrief(id, { announceChange = false } = {}) {
    const normalized = resolveHarnessId(id);
    activeExtract = normalized;

    for (const btn of extractTabBtns) {
      const isSelected = btn.dataset.extract === normalized;
      btn.setAttribute("aria-selected", String(isSelected));
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
    }
    if (extractPanelEl) {
      extractPanelEl.setAttribute("aria-labelledby", `bo-extract-tab-${normalized}`);
    }

    const h = getHarnessData(normalized);
    const briefUrl = h ? h.trackB.briefUrl : `./bakeoff/extract-${normalized}.md`;
    const displayName = h ? h.name : normalized.toUpperCase();
    const citesDisplay = h ? h.trackB.citationsDisplay : "100% valid citations";

    if (extractKickerEl) {
      extractKickerEl.textContent = `Reverse EXTRACT · extract-${normalized}.md · ${citesDisplay}`;
    }
    if (extractHeadingEl) {
      extractHeadingEl.textContent = `${displayName} — Extracted Intent Brief`;
    }
    if (extractRawLinkEl) {
      extractRawLinkEl.setAttribute("href", briefUrl);
    }
    if (extractHighlightsEl) {
      const highlights = h ? h.trackB.standoutFindings : [];
      extractHighlightsEl.replaceChildren(...highlights.map((item) => el("li", { textContent: item })));
      extractHighlightsEl.toggleAttribute("hidden", highlights.length === 0);
    }

    let rawText = briefCache.get(normalized);
    if (!rawText) {
      if (extractContentEl) {
        extractContentEl.replaceChildren(
          el("p", { className: "bp-md-p", textContent: `Loading extract-${normalized}.md…` })
        );
      }
      try {
        const res = await fetch(briefUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        rawText = await res.text();
        briefCache.set(normalized, rawText);
      } catch (_err) {
        if (extractContentEl) {
          const retryBtn = el("button", {
            type: "button",
            className: "btn btn--sm btn--primary",
            textContent: "Retry loading",
          });
          retryBtn.addEventListener("click", () => loadExtractBrief(normalized, { announceChange: true }));
          extractContentEl.replaceChildren(
            el("div", { className: "conflict-box", role: "alert" }, [
              el("div", { className: "conflict-box-title", textContent: `Could not load extract-${normalized}.md` }),
              el("p", {
                className: "bp-md-p",
                textContent:
                  "Serve demos/quickbay over a local HTTP server (browsers block relative fetch() under file://) or open the raw Markdown file directly.",
              }),
              el("div", { className: "bay-item-actions" }, [
                retryBtn,
                el("a", {
                  href: briefUrl,
                  className: "btn btn--sm btn--ghost",
                  target: "_blank",
                  rel: "noopener noreferrer",
                  textContent: "Open raw .md ↗",
                }),
              ]),
            ])
          );
        }
        return;
      }
    }

    if (extractRawCodeEl) extractRawCodeEl.textContent = rawText;
    if (extractContentEl) renderMarkdownBlocks(extractContentEl, rawText);
    syncExtractMode();

    if (announceChange) {
      announce(`Loaded Reverse Extract brief for ${displayName}.`);
      pushDemoEvent("demo_interact", { action: `bakeoff_extract_${normalized}` });
    }
  }

  async function loadScorecard() {
    try {
      const res = await fetch("./bakeoff/scorecard.json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      scorecard = await res.json();
      if (loadErrorEl) loadErrorEl.toggleAttribute("hidden", true);
      renderScorecardTables();
      selectHarness(activeHarness, { announceChange: false, updateUrl: false });
      if (activeTopTab === "scorecard") {
        loadExtractBrief(activeExtract, { announceChange: false });
      }
    } catch (_err) {
      if (loadErrorEl) {
        loadErrorEl.toggleAttribute("hidden", false);
        loadErrorEl.replaceChildren(
          el("div", { className: "conflict-box-title", textContent: "Could not load bakeoff/scorecard.json" }),
          el("p", {
            className: "bp-md-p",
            textContent:
              "Live build previews remain interactive below. Serve demos/quickbay via HTTP to load the full scorecard and Reverse Extract briefs.",
          })
        );
      }
    }
  }

  // Wire top-level tablist (click + Arrow/Home/End keyboard navigation)
  topTabBtns.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      selectTopTab(btn.dataset.topTab, { announceChange: true, updateUrl: true });
    });
    btn.addEventListener("keydown", (ev) => {
      const nextIdx = resolveTabKeyIndex(idx, ev.key, topTabBtns.length);
      if (nextIdx === null) return;
      ev.preventDefault();
      const nextBtn = topTabBtns[nextIdx];
      selectTopTab(nextBtn.dataset.topTab, { announceChange: true, updateUrl: true });
      nextBtn.focus();
    });
  });

  // Wire harness switcher pills (click + Arrow/Home/End keyboard navigation)
  harnessPillBtns.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      selectHarness(btn.dataset.harness, { announceChange: true, updateUrl: true });
    });
    btn.addEventListener("keydown", (ev) => {
      const nextIdx = resolveTabKeyIndex(idx, ev.key, harnessPillBtns.length);
      if (nextIdx === null) return;
      ev.preventDefault();
      const nextBtn = harnessPillBtns[nextIdx];
      selectHarness(nextBtn.dataset.harness, { announceChange: true, updateUrl: true });
      nextBtn.focus();
    });
  });

  // Wire viewport controls
  viewportBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectViewport(btn.dataset.viewport);
    });
  });

  // Wire Reverse Extract brief tabs (click + Arrow/Home/End keyboard navigation)
  extractTabBtns.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      loadExtractBrief(btn.dataset.extract, { announceChange: true });
    });
    btn.addEventListener("keydown", (ev) => {
      const nextIdx = resolveTabKeyIndex(idx, ev.key, extractTabBtns.length);
      if (nextIdx === null) return;
      ev.preventDefault();
      const nextBtn = extractTabBtns[nextIdx];
      loadExtractBrief(nextBtn.dataset.extract, { announceChange: true });
      nextBtn.focus();
    });
  });

  if (extractModeRenderedBtn) {
    extractModeRenderedBtn.addEventListener("click", () => {
      extractViewMode = "rendered";
      syncExtractMode();
    });
  }
  if (extractModeRawBtn) {
    extractModeRawBtn.addEventListener("click", () => {
      extractViewMode = "raw";
      syncExtractMode();
    });
  }

  // Initial URL state (?harness=agy|kiro|codex|qwen & optional ?tab=scorecard)
  try {
    const params = new URLSearchParams(window.location.search);
    activeHarness = resolveHarnessId(params.get("harness"));
    activeExtract = activeHarness;
    const requestedTab = (params.get("tab") || "").toLowerCase();
    if (requestedTab === "scorecard" || window.location.hash === "#scorecard" || window.location.hash === "#extract") {
      activeTopTab = "scorecard";
    }
  } catch (_err) {
    activeHarness = "agy";
  }

  // Restore host localStorage cleanly on page leave, tab hide, or outbound same-tab link clicks
  window.addEventListener("pagehide", unmountHarnessStorage);
  window.addEventListener("beforeunload", unmountHarnessStorage);
  window.addEventListener("pageshow", (ev) => {
    if (ev.persisted && activeTopTab === "builds" && mountedHarnessStorage === null) {
      mountHarnessFrame(activeHarness);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      unmountHarnessStorage();
    } else if (document.visibilityState === "visible" && activeTopTab === "builds" && mountedHarnessStorage === null) {
      mountHarnessFrame(activeHarness);
    }
  });
  document.addEventListener("click", (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) {
      return;
    }
    const anchor = ev.target && typeof ev.target.closest === "function" ? ev.target.closest("a[href]") : null;
    if (!anchor) return;
    if (anchor.getAttribute("target") === "_blank") return;
    const rawHref = (anchor.getAttribute("href") || "").trim();
    if (!rawHref || rawHref.startsWith("#")) return;
    unmountHarnessStorage();
  });

  wireDemoTelemetry();
  selectViewport("desktop");
  selectHarness(activeHarness, { announceChange: false, updateUrl: false });
  selectTopTab(activeTopTab, { announceChange: false, updateUrl: false });
  loadScorecard();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBakeoffShowcase, { once: true });
  } else {
    initBakeoffShowcase();
  }
}
