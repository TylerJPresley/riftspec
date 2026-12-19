/**
 * Explore Conway — Zero-Dependency XSS-Safe 3-Layer Riftspec Blueprint Viewer.
 * Fetches the live ./docs/blueprints/rsb-*.md files and renders them cleanly
 * via document.createElement + textContent only (zero innerHTML).
 */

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
    summary: "Four parts (Catalog, Planner, Storage, UI), internal & external seams, and shared contracts.",
    tone: "primary",
  }),
  Object.freeze({
    id: "catalog",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · Catalog",
    filename: "rsb-detail-catalog.md",
    path: "./docs/blueprints/rsb-detail-catalog.md",
    summary: "Verified 32-venue 4.0★+ dataset schema, CVB categories, contact fields, and filtering rules.",
    tone: "teal",
  }),
  Object.freeze({
    id: "planner",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · Planner",
    filename: "rsb-detail-planner.md",
    path: "./docs/blueprints/rsb-detail-planner.md",
    summary: "Random category picker groups, price filtering, anti-repeat exclusion, and visited fallback.",
    tone: "teal",
  }),
  Object.freeze({
    id: "storage",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · Storage",
    filename: "rsb-detail-storage.md",
    path: "./docs/blueprints/rsb-detail-storage.md",
    summary: "Browser-local persistence schema, prototype-safe JSON backup import/export, and confirmed reset.",
    tone: "teal",
  }),
  Object.freeze({
    id: "ui",
    layer: 3,
    layerLabel: "Layer 3 · Detail",
    title: "Detail · UI",
    filename: "rsb-detail-ui.md",
    path: "./docs/blueprints/rsb-detail-ui.md",
    summary: "Daylight Obsidian Light layout, scoped dark hero, XSS-safe DOM rendering, and accessibility limits.",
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
    const base = text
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

    // Top metadata lines right below # Title (e.g. Version: 0.2.0, Status: Approved, Scope: ...)
    if (seenFirstHeading && !pastMetadata && /^[A-Z][A-Za-z0-9 /&-]{1,28}:\s+.+$/.test(trimmed)) {
      const colonIdx = trimmed.indexOf(":");
      metadata.push({
        key: trimmed.slice(0, colonIdx).trim(),
        value: trimmed.slice(colonIdx + 1).trim(),
      });
      i++;
      continue;
    }

    // Headings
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

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const line = lines[i].trim();
        const m = line.match(/^(\d+)\.\s+(.+)$/);
        if (!m) break;
        items.push({ num: m[1], text: m[2].trim() });
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length) {
        const line = lines[i].trim();
        const m = line.match(/^[-*]\s+(.+)$/);
        if (!m) break;
        items.push(m[1].trim());
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    // Markdown pipe table (header | separator | rows)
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

    // Paragraph (join contiguous non-blank, non-heading, non-list, non-table lines)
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

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "className") node.className = String(v);
    else if (k === "textContent") node.textContent = String(v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === "string") node.appendChild(document.createTextNode(child));
    else node.appendChild(child);
  }
  return node;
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

  if (!tabsEl || !contentEl) return;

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
    tabsEl.replaceChildren();
    for (const doc of BLUEPRINT_DOCS) {
      const btn = el(
        "button",
        {
          type: "button",
          className: `bp-tab bp-tab--${doc.tone}`,
          role: "tab",
          id: `tab-${doc.id}`,
          "aria-selected": String(doc.id === activeId),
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
            const reduced = Boolean(
              window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
            );
            target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
          }
        });
        tocEl.appendChild(link);
      }
    }

    contentEl.replaceChildren();
    for (const block of parsed.blocks) {
      if (block.type === "heading") {
        if (block.level === 1) continue; // Shown in doc header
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
      } else if (block.type === "ol") {
        const ol = el("ol", { className: "bp-md-ol" });
        for (const item of block.items) {
          const li = el("li", { className: "bp-md-li" });
          appendInline(li, item.text);
          ol.appendChild(li);
        }
        contentEl.appendChild(ol);
      } else if (block.type === "ul") {
        const ul = el("ul", { className: "bp-md-ul" });
        for (const item of block.items) {
          const li = el("li", { className: "bp-md-li" });
          appendInline(li, item);
          ul.appendChild(li);
        }
        contentEl.appendChild(ul);
      }
    }

    syncModeButtons();
  }

  async function selectDoc(id, { announceChange = false } = {}) {
    const doc = BLUEPRINT_DOCS.find((d) => d.id === id) || BLUEPRINT_DOCS[0];
    activeId = doc.id;
    renderTabs();

    let rawText = cache.get(doc.id);
    if (!rawText) {
      contentEl.replaceChildren(
        el("p", { className: "bp-md-p", textContent: `Loading ${doc.filename}…` })
      );
      try {
        const res = await fetch(doc.path);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        rawText = await res.text();
        cache.set(doc.id, rawText);
      } catch (_err) {
        contentEl.replaceChildren(
          el("p", {
            className: "bp-md-p",
            textContent: `Could not load ${doc.filename}. Open the raw Markdown file directly via the link above.`,
          })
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
