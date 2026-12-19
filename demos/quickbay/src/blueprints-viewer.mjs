/**
 * QuickBay Auto Service — Zero-Dependency XSS-Safe 3-Layer Riftspec Blueprint Viewer.
 * Fetches the live ./docs/blueprints/rsb-*.md files and renders them cleanly
 * via document.createElement + textContent only (zero innerHTML).
 */

import { getLocalIsoDate } from "./catalog.mjs";
import { el } from "./dom.mjs";
import { loadState, setThemePreference } from "./storage.mjs";
import { wireDemoTelemetry } from "./telemetry.mjs";

export const BLUEPRINT_DOCS = Object.freeze([
  Object.freeze({
    id: "vision",
    layer: 1,
    layerLabel: "Layer 1 · Vision",
    title: "Vision",
    filename: "rsb-vision.md",
    path: "./docs/blueprints/rsb-vision.md",
    summary: "Product purpose, users, scenarios, quality floors, constraints, and owner decisions.",
    tone: "amber",
  }),
  Object.freeze({
    id: "structure",
    layer: 2,
    layerLabel: "Layer 2 · Structure",
    title: "Structure",
    filename: "rsb-structure.md",
    path: "./docs/blueprints/rsb-structure.md",
    summary: "Four parts (Catalog, Scheduler, Storage, UI), internal & external seams, and shared contracts.",
    tone: "primary",
  }),
  Object.freeze({
    id: "catalog",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · Catalog",
    filename: "rsb-detail-catalog.md",
    path: "./docs/blueprints/rsb-detail-catalog.md",
    summary: "3-bay configuration, 5 oil/maintenance packages, 08:00–17:30 operating window, and sample-day seed.",
    tone: "teal",
  }),
  Object.freeze({
    id: "scheduler",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · Scheduler",
    filename: "rsb-detail-scheduler.md",
    path: "./docs/blueprints/rsb-detail-scheduler.md",
    summary: "Half-open conflict detection, single-in-bay guard, 7-status lifecycle, KPIs, and return-visit drafts.",
    tone: "teal",
  }),
  Object.freeze({
    id: "storage",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · Storage",
    filename: "rsb-detail-storage.md",
    path: "./docs/blueprints/rsb-detail-storage.md",
    summary: "Browser-local persistence under quickbay-admin:v1, 64 KB prototype-safe backup import/export, and reset.",
    tone: "teal",
  }),
  Object.freeze({
    id: "ui",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · UI",
    filename: "rsb-detail-ui.md",
    path: "./docs/blueprints/rsb-detail-ui.md",
    summary: "Operate-mode 3-bay admin shell, Obsidian Dark/Light parity, zero-innerHTML XSS safety, and accessibility.",
    tone: "teal",
  }),
  Object.freeze({
    id: "published",
    layer: 0,
    badge: "PUB",
    layerLabel: "Published · Prose Spec",
    title: "Published Spec",
    filename: "published.md",
    path: "./docs/published.md",
    summary: "Prose-first publication Markdown generated via Riftspec Blueprints PUBLISH—ready for Word or Google Docs.",
    tone: "emerald",
  }),
]);

const CITATION_RE = /\b(?:vision|structure|detail\.[a-z]+)-\d+(?:\.\d+)*\b/;
const INLINE_TOKEN_RE = /(`[^`]+`|\*\*[^*]+\*\*|\b(?:vision|structure|detail\.[a-z]+)-\d+(?:\.\d+)*\b)/g;

/**
 * Pure Markdown block parser for Riftspec Blueprint documents.
 * Produces structured AST blocks safe to render without innerHTML.
 * @param {string} markdown
 * @returns {{ metadata: Array<{key: string, value: string}>, headings: Array<{id: string, level: number, text: string}>, blocks: Array<object> }}
 */
export function parseBlueprintMarkdown(markdown) {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const metadata = [];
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

  let i = 0;
  let seenFirstHeading = false;
  let pastMetadata = false;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (seenFirstHeading && !pastMetadata && /^[A-Z][A-Za-z0-9 /&-]{1,28}:\s+.+$/.test(trimmed)) {
      const colonIdx = trimmed.indexOf(":");
      metadata.push({
        key: trimmed.slice(0, colonIdx).trim(),
        value: trimmed.slice(colonIdx + 1).trim(),
      });
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const id = slugify(text);
      if (level === 1) {
        seenFirstHeading = true;
      } else {
        pastMetadata = true;
        headings.push({ id, level, text });
      }
      blocks.push({ type: "heading", level, id, text });
      i++;
      continue;
    }

    pastMetadata = true;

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
        i++;
      }
      return { type: expectedType, items };
    };

    const firstListLine = parseListLine(raw);
    if (firstListLine) {
      blocks.push(parseListBlock(firstListLine.type, firstListLine.indent));
      continue;
    }

    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|[\s:-]+(?:\|[\s:-]+)+\|?$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (line) =>
        line
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = splitRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    const paraLines = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (!next || /^#{1,4}\s+/.test(next) || /^\d+\.\s+/.test(next) || /^[-*]\s+/.test(next) || next.startsWith("|")) {
        break;
      }
      paraLines.push(next);
      i++;
    }
    blocks.push({ type: "p", text: paraLines.join(" ") });
  }

  return { metadata, headings, blocks };
}

function appendInline(parent, text) {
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
    } else if (CITATION_RE.test(token)) {
      const targetLayer = token.startsWith("vision-")
        ? "vision"
        : token.startsWith("structure-")
          ? "structure"
          : token.startsWith("detail.")
            ? token.slice("detail.".length).split("-")[0]
            : null;
      if (targetLayer && BLUEPRINT_DOCS.some((d) => d.id === targetLayer)) {
        parent.appendChild(
          el("a", {
            className: "bp-cite-pill",
            href: `#${targetLayer}`,
            textContent: token,
            title: `Jump to ${targetLayer} blueprint`,
          })
        );
      } else {
        parent.appendChild(el("span", { className: "bp-cite-pill", textContent: token }));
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

function initViewer() {
  const tabsEl = document.getElementById("bp-tabs");
  const panelEl = document.getElementById("bp-panel");
  const tocEl = document.getElementById("bp-toc");
  const metaBarEl = document.getElementById("bp-meta-bar");
  const contentEl = document.getElementById("bp-content");
  const rawEl = document.getElementById("bp-raw");
  const rawCodeEl = document.getElementById("bp-raw-code");
  const rawLinkEl = document.getElementById("bp-raw-link");
  const fileTitleEl = document.getElementById("bp-file-title");
  const fileSummaryEl = document.getElementById("bp-file-summary");
  const fileLayerEl = document.getElementById("bp-file-layer");
  const modeRenderedBtn = document.getElementById("bp-mode-rendered");
  const modeRawBtn = document.getElementById("bp-mode-raw");
  const announcer = document.getElementById("live-announcer");

  const themeToggleBtn = document.getElementById("bp-theme-toggle");
  const themeIconSun = document.getElementById("bp-theme-icon-sun");
  const themeIconMoon = document.getElementById("bp-theme-icon-moon");
  const themeLabel = document.getElementById("bp-theme-label");

  if (!tabsEl || !contentEl) return;

  const todayDate = getLocalIsoDate(new Date());
  let appState = loadState(todayDate).state;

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

  applyTheme(appState.theme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
      const nextTheme = appState.theme === "light" ? "dark" : "light";
      const saved = setThemePreference(appState, nextTheme);
      appState = saved.state;
      applyTheme(appState.theme);
      announce(`Switched to Obsidian ${nextTheme === "light" ? "Light" : "Dark"} mode.`);
    });
  }

  const cache = new Map();
  let activeId = "vision";
  let viewMode = "rendered";

  function announce(msg) {
    if (!announcer) return;
    announcer.textContent = "";
    window.requestAnimationFrame(() => {
      announcer.textContent = msg;
    });
  }

  function renderTabs() {
    if (tabsEl.children.length === BLUEPRINT_DOCS.length) {
      for (const doc of BLUEPRINT_DOCS) {
        const btn = document.getElementById(`tab-${doc.id}`);
        if (!btn) continue;
        const isSelected = doc.id === activeId;
        btn.setAttribute("tabindex", isSelected ? "0" : "-1");
        btn.setAttribute("aria-selected", String(isSelected));
      }
      return;
    }

    tabsEl.replaceChildren();
    for (let idx = 0; idx < BLUEPRINT_DOCS.length; idx += 1) {
      const doc = BLUEPRINT_DOCS[idx];
      const isSelected = doc.id === activeId;
      const btn = el(
        "button",
        {
          type: "button",
          className: `bp-tab bp-tab--${doc.tone}`,
          role: "tab",
          id: `tab-${doc.id}`,
          tabindex: isSelected ? "0" : "-1",
          "aria-selected": String(isSelected),
          "aria-controls": "bp-panel",
        },
        [
          el("span", { className: "bp-tab-layer", textContent: doc.badge || `L${doc.layer}` }),
          el("span", { className: "bp-tab-title", textContent: doc.title }),
        ]
      );
      btn.addEventListener("click", () => {
        if (window.location.hash !== `#${doc.id}`) {
          window.history.replaceState(null, "", `#${doc.id}`);
        }
        selectDoc(doc.id, { announceChange: true });
        document.getElementById(`tab-${doc.id}`)?.focus({ preventScroll: true });
      });
      btn.addEventListener("keydown", (ev) => {
        let nextIdx = null;
        if (ev.key === "ArrowRight") nextIdx = (idx + 1) % BLUEPRINT_DOCS.length;
        else if (ev.key === "ArrowLeft") nextIdx = (idx - 1 + BLUEPRINT_DOCS.length) % BLUEPRINT_DOCS.length;
        else if (ev.key === "Home") nextIdx = 0;
        else if (ev.key === "End") nextIdx = BLUEPRINT_DOCS.length - 1;
        if (nextIdx !== null) {
          ev.preventDefault();
          const nextDoc = BLUEPRINT_DOCS[nextIdx];
          if (window.location.hash !== `#${nextDoc.id}`) {
            window.history.replaceState(null, "", `#${nextDoc.id}`);
          }
          selectDoc(nextDoc.id, { announceChange: true });
          const nextBtn = document.getElementById(`tab-${nextDoc.id}`);
          if (nextBtn) nextBtn.focus();
        }
      });
      tabsEl.appendChild(btn);
    }
  }

  function syncModeButtons() {
    if (modeRenderedBtn) modeRenderedBtn.setAttribute("aria-pressed", String(viewMode === "rendered"));
    if (modeRawBtn) modeRawBtn.setAttribute("aria-pressed", String(viewMode === "raw"));
    if (contentEl) contentEl.toggleAttribute("hidden", viewMode !== "rendered");
    if (rawEl) rawEl.toggleAttribute("hidden", viewMode !== "raw");
  }

  function renderMarkdownDoc(doc, rawText) {
    const parsed = parseBlueprintMarkdown(rawText);

    if (fileLayerEl) {
      fileLayerEl.textContent = `${doc.layerLabel} · ${doc.filename}`;
      fileLayerEl.className = `bp-doc-layer bp-doc-layer--${doc.tone}`;
    }
    if (fileTitleEl) fileTitleEl.textContent = doc.title;
    if (fileSummaryEl) fileSummaryEl.textContent = doc.summary;
    if (rawLinkEl) rawLinkEl.setAttribute("href", doc.path);
    if (rawCodeEl) rawCodeEl.textContent = rawText;

    if (metaBarEl) {
      metaBarEl.replaceChildren();
      for (const m of parsed.metadata) {
        metaBarEl.appendChild(
          el("span", { className: "bp-meta-pill" }, [
            el("span", { className: "bp-meta-key", textContent: `${m.key}:` }),
            el("span", { className: "bp-meta-val", textContent: m.value }),
          ])
        );
      }
      metaBarEl.toggleAttribute("hidden", parsed.metadata.length === 0);
    }

    if (tocEl) {
      tocEl.replaceChildren();
      const minTocLevel = doc.id === "published" ? 2 : 3;
      const navHeadings = parsed.headings.filter((h) => h.level >= minTocLevel);
      for (const h of navHeadings) {
        const link = el("a", {
          className: `bp-toc-link bp-toc-link--l${h.level}`,
          href: `#sec-${h.id}`,
          textContent: h.text,
        });
        link.addEventListener("click", (ev) => {
          ev.preventDefault();
          if (viewMode !== "rendered") {
            viewMode = "rendered";
            syncModeButtons();
          }
          const target = document.getElementById(`sec-${h.id}`);
          if (target) {
            const prefersReducedMotion = Boolean(
              window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
            );
            target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
          }
        });
        tocEl.appendChild(link);
      }
    }

    const renderList = (listBlock) => {
      const isOl = listBlock.type === "ol";
      const listEl = el(isOl ? "ol" : "ul", { className: isOl ? "bp-md-ol" : "bp-md-ul" });
      for (const item of listBlock.items) {
        const li = el("li", { className: "bp-md-li" });
        appendInline(li, typeof item === "string" ? item : item.text);
        if (item && Array.isArray(item.children)) {
          for (const childList of item.children) {
            li.appendChild(renderList(childList));
          }
        }
        listEl.appendChild(li);
      }
      return listEl;
    };

    contentEl.replaceChildren();
    for (const block of parsed.blocks) {
      if (block.type === "heading") {
        if (block.level === 1) continue;
        const tag = block.level === 2 ? "h2" : block.level === 3 ? "h3" : "h4";
        const headingNode = el(tag, {
          id: `sec-${block.id}`,
          className: `bp-md-h${block.level}`,
        });
        appendInline(headingNode, block.text);
        contentEl.appendChild(headingNode);
      } else if (block.type === "p") {
        const p = el("p", { className: "bp-md-p" });
        appendInline(p, block.text);
        contentEl.appendChild(p);
      } else if (block.type === "table") {
        const theadRow = el("tr");
        for (const h of block.headers) {
          const th = el("th", { scope: "col" });
          appendInline(th, h);
          theadRow.appendChild(th);
        }
        const tbody = el("tbody");
        for (const row of block.rows) {
          const tr = el("tr");
          for (const cell of row) {
            const td = el("td");
            appendInline(td, cell);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        }
        contentEl.appendChild(
          el("div", { className: "bp-table-wrap" }, [
            el("table", { className: "bp-table" }, [el("thead", {}, [theadRow]), tbody]),
          ])
        );
      } else if (block.type === "ol" || block.type === "ul") {
        contentEl.appendChild(renderList(block));
      }
    }

    syncModeButtons();
  }

  async function selectDoc(id, { announceChange = false } = {}) {
    const doc = BLUEPRINT_DOCS.find((d) => d.id === id) || BLUEPRINT_DOCS[0];
    activeId = doc.id;
    renderTabs();
    if (panelEl) {
      panelEl.setAttribute("aria-labelledby", `tab-${doc.id}`);
    }

    let rawText = cache.get(doc.id);
    if (!rawText) {
      contentEl.replaceChildren(el("p", { className: "bp-md-p", textContent: `Loading ${doc.filename}…` }));
      try {
        const res = await fetch(doc.path);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        rawText = await res.text();
        cache.set(doc.id, rawText);
      } catch (_err) {
        const retryBtn = el("button", {
          type: "button",
          className: "btn btn--sm btn--primary",
          textContent: "Retry loading",
        });
        retryBtn.addEventListener("click", () => selectDoc(doc.id, { announceChange: true }));
        contentEl.replaceChildren(
          el("div", { className: "conflict-box", role: "alert" }, [
            el("div", { className: "conflict-box-title", textContent: `Could not load ${doc.filename}` }),
            el("p", {
              className: "bp-md-p",
              textContent:
                "If you opened blueprints.html directly via file://, browsers block relative fetch() calls. Serve demos/quickbay with a local HTTP server (for example, python3 -m http.server 8080 --directory demos/quickbay) or open the raw Markdown file directly.",
            }),
            el("div", { className: "bay-item-actions" }, [
              retryBtn,
              el("a", {
                href: doc.path,
                className: "btn btn--sm btn--ghost",
                target: "_blank",
                rel: "noopener noreferrer",
                textContent: "Open raw file ↗",
              }),
            ]),
          ])
        );
        return;
      }
    }

    renderMarkdownDoc(doc, rawText);
    if (announceChange) {
      announce(`Loaded ${doc.layerLabel}: ${doc.filename}`);
    }
  }

  if (modeRenderedBtn) {
    modeRenderedBtn.addEventListener("click", () => {
      viewMode = "rendered";
      syncModeButtons();
    });
  }
  if (modeRawBtn) {
    modeRawBtn.addEventListener("click", () => {
      viewMode = "raw";
      syncModeButtons();
    });
  }

  window.addEventListener("hashchange", () => {
    const hashId = window.location.hash.replace(/^#/, "").toLowerCase();
    if (BLUEPRINT_DOCS.some((d) => d.id === hashId) && hashId !== activeId) {
      selectDoc(hashId, { announceChange: true });
    }
  });

  wireDemoTelemetry();
  const initialHash = window.location.hash.replace(/^#/, "").toLowerCase();
  const initialId = BLUEPRINT_DOCS.some((d) => d.id === initialHash) ? initialHash : "vision";
  selectDoc(initialId);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initViewer, { once: true });
  } else {
    initViewer();
  }
}
