// SPDX-License-Identifier: MIT
// Built-in 3-Layer Riftspec Blueprints Viewer for QuickBay Auto Service.
// Strictly constructs DOM nodes via ./dom.mjs (createElement, createTextNode,
// textContent, setAttribute, replaceChildren) with safe URL scheme filtering.

import { el, svgIcon, isSafeUrl, clearAndAppend } from "./dom.mjs";

export const BLUEPRINT_DOCS = Object.freeze([
  Object.freeze({
    id: "vision",
    label: "L1 · Vision",
    title: "Layer 1: Vision",
    path: "./docs/blueprints/rsb-vision.md",
  }),
  Object.freeze({
    id: "structure",
    label: "L2 · Structure",
    title: "Layer 2: Structure",
    path: "./docs/blueprints/rsb-structure.md",
  }),
  Object.freeze({
    id: "catalog",
    label: "L3 · Catalog",
    title: "Layer 3: Catalog",
    path: "./docs/blueprints/rsb-detail-catalog.md",
  }),
  Object.freeze({
    id: "scheduler",
    label: "L3 · Scheduler",
    title: "Layer 3: Scheduler",
    path: "./docs/blueprints/rsb-detail-scheduler.md",
  }),
  Object.freeze({
    id: "storage",
    label: "L3 · Storage",
    title: "Layer 3: Storage",
    path: "./docs/blueprints/rsb-detail-storage.md",
  }),
  Object.freeze({
    id: "ui",
    label: "L3 · UI",
    title: "Layer 3: UI",
    path: "./docs/blueprints/rsb-detail-ui.md",
  }),
]);

export const OPTIONAL_PUBLISHED_DOC = Object.freeze({
  id: "published",
  label: "PUB · Published Spec",
  title: "Published Specification",
  path: "./docs/published.md",
});

const HEADING_RE = /^(#{1,4})\s+(.+?)\s*#*$/;
const FENCE_OPEN_RE = /^```([a-zA-Z0-9_+-]*)\s*$/;
const FENCE_CLOSE_RE = /^```\s*$/;
const HR_RE = /^(?:-{3,}|\*{3,}|_{3,})\s*$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const LIST_ITEM_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;

function isAllowedMarkdownHref(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) return false;
  if (!isSafeUrl(trimmed)) return false;
  if (trimmed.startsWith("//")) return false;
  if (trimmed.startsWith("./") || trimmed.startsWith("../") || trimmed.startsWith("#")) {
    return true;
  }
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith("https:") ||
    lower.startsWith("http:") ||
    lower.startsWith("mailto:")
  );
}

function stripInlineSyntax(text) {
  return String(text)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

function makeUniqueSlug(rawText, slugCounts) {
  const base = stripInlineSyntax(rawText)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "section";

  const seen = slugCounts.get(base) || 0;
  slugCounts.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen + 1}`;
}

function findBalancedParenClose(str, openParenIdx) {
  let depth = 0;
  for (let i = openParenIdx; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function appendText(parent, text, doc) {
  if (text.length > 0) {
    parent.appendChild(doc.createTextNode(text));
  }
}

function appendInlineMarkdown(parent, text, doc, allowLinks = true) {
  const input = String(text ?? "");
  let i = 0;
  let plainStart = 0;

  const flushPlain = (endIdx) => {
    if (endIdx > plainStart) {
      appendText(parent, input.slice(plainStart, endIdx), doc);
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // Inline code span: `...`
    if (ch === "`") {
      const closeIdx = input.indexOf("`", i + 1);
      if (closeIdx > i + 1) {
        flushPlain(i);
        const codeNode = el("code", {}, [input.slice(i + 1, closeIdx)], doc);
        parent.appendChild(codeNode);
        i = closeIdx + 1;
        plainStart = i;
        continue;
      }
    }

    // Markdown link: [label](url)
    if (allowLinks && ch === "[") {
      const closeBracket = input.indexOf("]", i + 1);
      if (closeBracket > i + 1 && input[closeBracket + 1] === "(") {
        const closeParen = findBalancedParenClose(input, closeBracket + 1);
        if (closeParen > closeBracket + 1) {
          const label = input.slice(i + 1, closeBracket);
          const rawHref = input.slice(closeBracket + 2, closeParen).trim();
          flushPlain(i);

          if (isAllowedMarkdownHref(rawHref)) {
            const isExternal = /^https?:/i.test(rawHref);
            const attrs = isExternal
              ? { href: rawHref, target: "_blank", rel: "noopener noreferrer" }
              : { href: rawHref };
            const anchor = el("a", attrs, [], doc);
            appendInlineMarkdown(anchor, label, doc, false);
            parent.appendChild(anchor);
          } else {
            appendInlineMarkdown(parent, label, doc, false);
          }

          i = closeParen + 1;
          plainStart = i;
          continue;
        }
      }
    }

    // Bold: **text**
    if (ch === "*" && input[i + 1] === "*") {
      const closeBold = input.indexOf("**", i + 2);
      if (closeBold > i + 2) {
        flushPlain(i);
        const strong = el("strong", {}, [], doc);
        appendInlineMarkdown(strong, input.slice(i + 2, closeBold), doc, allowLinks);
        parent.appendChild(strong);
        i = closeBold + 2;
        plainStart = i;
        continue;
      }
    }

    // Italic: *text*
    if (ch === "*" && input[i + 1] !== "*" && input[i + 1] !== " " && input[i + 1] !== undefined) {
      let closeItalic = -1;
      for (let j = i + 1; j < input.length; j++) {
        if (input[j] === "*" && input[j - 1] !== " " && input[j + 1] !== "*") {
          closeItalic = j;
          break;
        }
      }
      if (closeItalic > i + 1) {
        flushPlain(i);
        const em = el("em", {}, [], doc);
        appendInlineMarkdown(em, input.slice(i + 1, closeItalic), doc, allowLinks);
        parent.appendChild(em);
        i = closeItalic + 1;
        plainStart = i;
        continue;
      }
    }

    i++;
  }

  flushPlain(input.length);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
    } else if (trimmed[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableStart(lines, idx) {
  if (idx + 1 >= lines.length) return false;
  const headerLine = lines[idx];
  const sepLine = lines[idx + 1];
  if (!headerLine.includes("|")) return false;
  if (!TABLE_SEP_RE.test(sepLine)) return false;
  if (!sepLine.includes("|") && !sepLine.includes("---")) return false;
  return splitTableRow(headerLine).length >= 1;
}

function isBlockStart(lines, idx) {
  const line = lines[idx];
  if (line.trim().length === 0) return true;
  if (FENCE_OPEN_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (BLOCKQUOTE_RE.test(line)) return true;
  if (LIST_ITEM_RE.test(line)) return true;
  if (isTableStart(lines, idx)) return true;
  return false;
}

function parseBlocks(lines, doc, slugCounts, depth = 0) {
  const nodes = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().length === 0) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(FENCE_OPEN_RE);
    if (fenceMatch) {
      const lang = fenceMatch[1];
      const codeLines = [];
      i++;
      while (i < lines.length && !FENCE_CLOSE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && FENCE_CLOSE_RE.test(lines[i])) {
        i++;
      }
      const codeAttrs = lang ? { className: `language-${lang}` } : {};
      const codeEl = el("code", codeAttrs, [codeLines.join("\n")], doc);
      nodes.push(el("pre", {}, [codeEl], doc));
      continue;
    }

    // Headings h1-h4
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const slug = makeUniqueSlug(content, slugCounts);
      const heading = el(`h${level}`, { id: slug }, [], doc);
      appendInlineMarkdown(heading, content, doc);
      nodes.push(heading);
      i++;
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      nodes.push(el("hr", {}, [], doc));
      i++;
      continue;
    }

    // Pipe table wrapped in .table-scroll
    if (isTableStart(lines, i)) {
      const headerCells = splitTableRow(lines[i]);
      i += 2; // Skip header and separator lines

      const headRow = el("tr", {}, [], doc);
      for (const cellText of headerCells) {
        const th = el("th", { scope: "col" }, [], doc);
        appendInlineMarkdown(th, cellText, doc);
        headRow.appendChild(th);
      }
      const thead = el("thead", {}, [headRow], doc);

      const tbody = el("tbody", {}, [], doc);
      while (i < lines.length && lines[i].trim().length > 0 && lines[i].includes("|")) {
        const rowCells = splitTableRow(lines[i]);
        const tr = el("tr", {}, [], doc);
        const colCount = Math.max(headerCells.length, rowCells.length);
        for (let c = 0; c < colCount; c++) {
          const td = el("td", {}, [], doc);
          appendInlineMarkdown(td, rowCells[c] ?? "", doc);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
        i++;
      }

      const table = el("table", {}, [thead, tbody], doc);
      nodes.push(el("div", { className: "table-scroll" }, [table], doc));
      continue;
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines = [];
      while (i < lines.length) {
        const qm = lines[i].match(BLOCKQUOTE_RE);
        if (!qm) break;
        quoteLines.push(qm[1]);
        i++;
      }
      const blockquote = el("blockquote", {}, [], doc);
      if (depth < 4) {
        const innerBlocks = parseBlocks(quoteLines, doc, slugCounts, depth + 1);
        for (const b of innerBlocks) blockquote.appendChild(b);
      } else {
        const p = el("p", {}, [], doc);
        appendInlineMarkdown(p, quoteLines.join(" "), doc);
        blockquote.appendChild(p);
      }
      nodes.push(blockquote);
      continue;
    }

    // Ordered and unordered lists (with nested sub-lists)
    if (LIST_ITEM_RE.test(line)) {
      const stack = [];
      let rootList = null;

      while (i < lines.length) {
        const itemMatch = lines[i].match(LIST_ITEM_RE);
        if (!itemMatch) break;

        const indent = itemMatch[1].replace(/\t/g, "  ").length;
        const marker = itemMatch[2];
        const text = itemMatch[3];
        const listType = /^\d+\.$/.test(marker) ? "ol" : "ul";

        if (stack.length === 0) {
          rootList = el(listType, {}, [], doc);
          stack.push({ listEl: rootList, type: listType, indent, lastLi: null });
        } else {
          let top = stack[stack.length - 1];
          if (indent > top.indent) {
            const nested = el(listType, {}, [], doc);
            const targetParent = top.lastLi || top.listEl;
            targetParent.appendChild(nested);
            stack.push({ listEl: nested, type: listType, indent, lastLi: null });
          } else {
            while (stack.length > 1 && indent < stack[stack.length - 1].indent) {
              stack.pop();
            }
            top = stack[stack.length - 1];
            if (top.type !== listType && indent <= top.indent) {
              if (stack.length === 1) {
                nodes.push(rootList);
                rootList = el(listType, {}, [], doc);
                stack[0] = { listEl: rootList, type: listType, indent, lastLi: null };
              } else {
                stack.pop();
                const parentFrame = stack[stack.length - 1];
                const siblingList = el(listType, {}, [], doc);
                const targetParent = parentFrame.lastLi || parentFrame.listEl;
                targetParent.appendChild(siblingList);
                stack.push({ listEl: siblingList, type: listType, indent, lastLi: null });
              }
            }
          }
        }

        const currentFrame = stack[stack.length - 1];
        const li = el("li", {}, [], doc);
        appendInlineMarkdown(li, text, doc);
        currentFrame.listEl.appendChild(li);
        currentFrame.lastLi = li;
        i++;
      }

      if (rootList) {
        nodes.push(rootList);
      }
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (i < lines.length && !isBlockStart(lines, i)) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      const p = el("p", {}, [], doc);
      appendInlineMarkdown(p, paraLines.join(" "), doc);
      nodes.push(p);
    } else {
      i++;
    }
  }

  return nodes;
}

/**
 * Converts Markdown text into a safe, semantic DOM tree inside a .bp-prose wrapper
 * using createElement, createTextNode, textContent, and setAttribute exclusively.
 */
export function parseMarkdownToDom(markdown, doc = globalThis.document) {
  if (!doc || typeof doc.createElement !== "function" || typeof doc.createTextNode !== "function") {
    throw new Error("parseMarkdownToDom() requires a Document with createElement and createTextNode");
  }

  const normalized = String(markdown ?? "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const slugCounts = new Map();
  const blocks = parseBlocks(lines, doc, slugCounts, 0);

  return el("div", { className: "bp-prose" }, blocks, doc);
}

async function probePublishedDoc(publishedDoc, fetchImpl) {
  if (!publishedDoc || typeof fetchImpl !== "function") return null;

  try {
    const headRes = await fetchImpl(publishedDoc.path, { method: "HEAD" });
    if (headRes && (headRes.status === 200 || (headRes.ok && headRes.status === undefined))) {
      return publishedDoc;
    }
    if (headRes && (headRes.status === 405 || headRes.status === 501)) {
      const getRes = await fetchImpl(publishedDoc.path, { method: "GET" });
      if (getRes && (getRes.status === 200 || (getRes.ok && getRes.status === undefined))) {
        return publishedDoc;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function normalizeHashId(rawHash) {
  return String(rawHash ?? "")
    .replace(/^#/, "")
    .trim()
    .toLowerCase();
}

function buildErrorPanel(docEntry, detailMessage, onRetry, doc) {
  const retryBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn-primary",
      dataset: { action: "retry" },
      onClick: onRetry,
    },
    [svgIcon("rotate-ccw", { size: 16 }, doc), "Retry loading blueprint"],
    doc
  );

  const banner = el(
    "div",
    { className: "notice-banner notice-error", role: "alert" },
    [
      el(
        "div",
        { className: "notice-banner-content" },
        [
          svgIcon("alert-triangle", { size: 18 }, doc),
          el(
            "div",
            {},
            [
              el("strong", {}, [`Could not load ${docEntry.label}`], doc),
              el(
                "p",
                { className: "section-meta" },
                [`Unable to fetch ${docEntry.path}${detailMessage ? ` (${detailMessage})` : ""}.`],
                doc
              ),
            ],
            doc
          ),
        ],
        doc
      ),
      retryBtn,
    ],
    doc
  );

  const localServerHint = el(
    "div",
    { className: "notice-banner notice-info" },
    [
      el(
        "div",
        { className: "notice-banner-content" },
        [
          svgIcon("info", { size: 18 }, doc),
          el(
            "div",
            {},
            [
              el("strong", {}, ["Opened locally via file://?"], doc),
              el(
                "p",
                {},
                [
                  "Browsers block local fetch requests when pages are opened directly over file:// URLs. Serve this directory with a local static HTTP server such as ",
                  el("code", {}, ["python3 -m http.server 8080"], doc),
                  " and open ",
                  el("code", {}, ["http://localhost:8080/blueprints.html"], doc),
                  ".",
                ],
                doc
              ),
            ],
            doc
          ),
        ],
        doc
      ),
    ],
    doc
  );

  return el("div", { className: "bp-prose" }, [banner, localServerHint], doc);
}

/**
 * Initializes the interactive 3-Layer Blueprints Viewer with ARIA tabs,
 * keyboard navigation, hash deep-linking, optional PUB spec probing, and error retry.
 */
export async function initBlueprintViewer(opts = {}) {
  const doc = opts.document ?? globalThis.document;
  const win = opts.window ?? globalThis.window;
  const fetchImpl = opts.fetch ?? globalThis.fetch;

  if (!doc || typeof doc.getElementById !== "function") {
    throw new Error("initBlueprintViewer() requires a Document with getElementById");
  }

  const tablistEl = opts.tablist ?? doc.getElementById("bp-tablist");
  const panelEl = opts.panel ?? doc.getElementById("bp-panel");
  const contentEl = opts.content ?? doc.getElementById("bp-content");
  const announcerEl = opts.announcer ?? doc.getElementById("live-announcer");

  if (!tablistEl || !panelEl || !contentEl) {
    throw new Error("initBlueprintViewer() requires #bp-tablist, #bp-panel, and #bp-content elements");
  }

  const baseDocs = Array.isArray(opts.docs) && opts.docs.length > 0 ? opts.docs : BLUEPRINT_DOCS;
  const publishedCandidate =
    opts.publishedDoc === undefined ? OPTIONAL_PUBLISHED_DOC : opts.publishedDoc;

  const docs = [...baseDocs];
  const probedPublished = await probePublishedDoc(publishedCandidate, fetchImpl);
  if (probedPublished) {
    docs.push(probedPublished);
  }

  const cache = new Map();
  const tabButtons = new Map();
  const panelId = panelEl.getAttribute("id") || "bp-panel";
  let activeId = docs[0].id;
  let loadSeq = 0;
  let currentLoadPromise = Promise.resolve();

  function announce(message) {
    if (announcerEl) {
      announcerEl.textContent = String(message);
    }
  }

  function updateHash(docId) {
    const targetHash = `#${docId}`;
    if (!win) return;
    try {
      if (win.history && typeof win.history.replaceState === "function") {
        win.history.replaceState(null, "", targetHash);
        return;
      }
    } catch {
      // Fallback for restricted origins such as file://
    }
    try {
      if (win.location) {
        win.location.hash = targetHash;
      }
    } catch {
      // Ignore non-writable location objects
    }
  }

  function syncTabAttributes(selectedId) {
    for (const entry of docs) {
      const btn = tabButtons.get(entry.id);
      if (!btn) continue;
      const isSelected = entry.id === selectedId;
      btn.setAttribute("aria-selected", isSelected ? "true" : "false");
      btn.setAttribute("tabindex", isSelected ? "0" : "-1");
    }
    panelEl.setAttribute("aria-labelledby", `bp-tab-${selectedId}`);
  }

  async function loadDoc(docId, { forceReload = false, updateUrl = true } = {}) {
    const entry = docs.find((d) => d.id === docId) || docs[0];
    activeId = entry.id;
    syncTabAttributes(entry.id);
    if (updateUrl) {
      updateHash(entry.id);
    }

    const seq = ++loadSeq;

    if (!forceReload && cache.has(entry.id)) {
      const rendered = parseMarkdownToDom(cache.get(entry.id), doc);
      clearAndAppend(contentEl, rendered);
      announce(`Loaded ${entry.label}: ${entry.title}`);
      return { ok: true, id: entry.id };
    }

    clearAndAppend(
      contentEl,
      el("div", { className: "bp-prose" }, [
        el("p", { className: "section-meta" }, [`Loading ${entry.label}…`], doc),
      ], doc)
    );

    try {
      if (typeof fetchImpl !== "function") {
        throw new Error("fetch is unavailable in this environment");
      }
      const res = await fetchImpl(entry.path, { method: "GET" });
      if (seq !== loadSeq) return { ok: false, stale: true };

      if (!res || !res.ok) {
        const statusInfo = res && res.status ? `HTTP ${res.status}` : "unavailable";
        throw new Error(statusInfo);
      }

      const markdown = await res.text();
      if (seq !== loadSeq) return { ok: false, stale: true };

      cache.set(entry.id, markdown);
      const rendered = parseMarkdownToDom(markdown, doc);
      clearAndAppend(contentEl, rendered);
      announce(`Loaded ${entry.label}: ${entry.title}`);
      return { ok: true, id: entry.id };
    } catch (err) {
      if (seq !== loadSeq) return { ok: false, stale: true };
      const reason = err && err.message ? err.message : "network error";
      const errorPanel = buildErrorPanel(
        entry,
        reason,
        () => {
          currentLoadPromise = loadDoc(entry.id, { forceReload: true, updateUrl: false });
        },
        doc
      );
      clearAndAppend(contentEl, errorPanel);
      announce(`Could not load ${entry.label}: ${reason}`);
      return { ok: false, id: entry.id, error: reason };
    }
  }

  function selectDoc(docId, options = {}) {
    currentLoadPromise = loadDoc(docId, options);
    return currentLoadPromise;
  }

  function handleTabKeydown(event, index) {
    let targetIndex = -1;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        targetIndex = (index + 1) % docs.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        targetIndex = (index - 1 + docs.length) % docs.length;
        break;
      case "Home":
        targetIndex = 0;
        break;
      case "End":
        targetIndex = docs.length - 1;
        break;
      default:
        return;
    }

    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }

    const nextEntry = docs[targetIndex];
    const nextBtn = tabButtons.get(nextEntry.id);
    if (nextBtn && typeof nextBtn.focus === "function") {
      nextBtn.focus();
    }
    selectDoc(nextEntry.id, { updateUrl: true });
  }

  // Render ARIA tabs into #bp-tablist
  const renderedTabs = docs.map((entry, idx) => {
    const btn = el(
      "button",
      {
        type: "button",
        id: `bp-tab-${entry.id}`,
        className: "bp-tab",
        role: "tab",
        "aria-selected": "false",
        "aria-controls": panelId,
        tabindex: "-1",
        dataset: { docId: entry.id },
        onClick: () => {
          selectDoc(entry.id, { updateUrl: true });
        },
        onKeydown: (event) => {
          handleTabKeydown(event, idx);
        },
      },
      [entry.label],
      doc
    );
    tabButtons.set(entry.id, btn);
    return btn;
  });

  tablistEl.setAttribute("role", "tablist");
  clearAndAppend(tablistEl, renderedTabs);

  const onHashChange = () => {
    const hashId = normalizeHashId(win?.location?.hash);
    if (hashId && docs.some((d) => d.id === hashId) && hashId !== activeId) {
      selectDoc(hashId, { updateUrl: false });
    }
  };

  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("hashchange", onHashChange);
  }

  const initialHashId = normalizeHashId(opts.initialHash ?? win?.location?.hash);
  const initialId = docs.some((d) => d.id === initialHashId) ? initialHashId : docs[0].id;
  await selectDoc(initialId, { updateUrl: false });

  return {
    getDocs() {
      return [...docs];
    },
    getActiveId() {
      return activeId;
    },
    selectDoc(id, options) {
      return selectDoc(id, options);
    },
    reload() {
      return selectDoc(activeId, { forceReload: true, updateUrl: false });
    },
    pendingLoad() {
      return currentLoadPromise;
    },
    destroy() {
      if (win && typeof win.removeEventListener === "function") {
        win.removeEventListener("hashchange", onHashChange);
      }
    },
  };
}

function autoMount() {
  if (typeof globalThis.document === "undefined") return;
  const doc = globalThis.document;
  if (!doc || typeof doc.getElementById !== "function") return;
  if (!doc.getElementById("bp-tablist") || !doc.getElementById("bp-content")) return;

  const start = () => {
    initBlueprintViewer().catch(() => {
      // Load failures are surfaced directly in #bp-content.
    });
  };

  if (doc.readyState === "loading" && typeof doc.addEventListener === "function") {
    doc.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}

autoMount();
