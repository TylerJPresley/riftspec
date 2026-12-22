// SPDX-License-Identifier: MIT
/**
 * QuickBay Auto Service — static blueprint viewer.
 *
 * Fetches the governing Riftspec Blueprint Markdown over relative `./` URLs and
 * renders it into semantic DOM nodes. The Markdown renderer is line-based and
 * builds every node with `document.createElement` plus `textContent`, so no
 * document text is ever interpreted as markup.
 */

import { el, replaceChildren } from "./dom.mjs";

export const BLUEPRINT_FILES = Object.freeze([
  { id: "vision", label: "L1 Vision", file: "./docs/blueprints/rsb-vision.md" },
  { id: "structure", label: "L2 Structure", file: "./docs/blueprints/rsb-structure.md" },
  { id: "catalog", label: "L3 Catalog", file: "./docs/blueprints/rsb-detail-catalog.md" },
  { id: "scheduler", label: "L3 Scheduler", file: "./docs/blueprints/rsb-detail-scheduler.md" },
  { id: "storage", label: "L3 Storage", file: "./docs/blueprints/rsb-detail-storage.md" },
  { id: "ui", label: "L3 UI", file: "./docs/blueprints/rsb-detail-ui.md" },
  { id: "published", label: "PUB Published Spec", file: "./docs/published.md", optional: true },
]);

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const FENCE_RE = /^\s*```/;
const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const BLOCKQUOTE_RE = /^\s*>\s?(.*)$/;
const LIST_RE = /^(\s*)(?:([-*+])|(\d+)\.)\s+(.*)$/;
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const INLINE_RE = /(\*\*[^*]+\*\*|`[^`]+`)/g;

/** Render inline bold and code spans into safe text nodes. */
export function parseInline(text) {
  const nodes = [];
  let lastIndex = 0;
  const source = String(text);

  for (const match of source.matchAll(INLINE_RE)) {
    if (match.index > lastIndex) {
      nodes.push(document.createTextNode(source.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(el("strong", { text: token.slice(2, -2) }));
    } else {
      nodes.push(el("code", { text: token.slice(1, -1) }));
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < source.length) {
    nodes.push(document.createTextNode(source.slice(lastIndex)));
  }
  return nodes;
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function buildTable(rows) {
  const header = rows[0];
  const body = rows.slice(2);
  const table = el("table", {});

  const thead = el("thead", {}, [
    el(
      "tr",
      {},
      header.map((cell) => el("th", { scope: "col" }, [parseInline(cell)])),
    ),
  ]);
  table.appendChild(thead);

  if (body.length > 0) {
    const tbody = el("tbody", {});
    for (const row of body) {
      tbody.appendChild(
        el(
          "tr",
          {},
          header.map((_, index) => el("td", {}, [parseInline(row[index] ?? "")])),
        ),
      );
    }
    table.appendChild(tbody);
  }

  return table;
}

function buildList(items, ordered) {
  const list = el(ordered ? "ol" : "ul", {});
  for (const item of items) {
    list.appendChild(item);
  }
  return list;
}

/**
 * Parse Markdown source into an array of semantic block nodes.
 *
 * Supports ATX headings, fenced code blocks, pipe tables, blockquotes,
 * horizontal rules, nested ordered and unordered lists, and paragraphs.
 */
export function parseMarkdown(source) {
  const lines = String(source).replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (line.trim() === "") {
      index++;
      continue;
    }

    if (FENCE_RE.test(line)) {
      const code = [];
      index++;
      while (index < lines.length && !FENCE_RE.test(lines[index])) {
        code.push(lines[index]);
        index++;
      }
      index++;
      blocks.push(el("pre", {}, [el("code", { text: code.join("\n") })]));
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = Math.min(heading[1].length, 6);
      blocks.push(el(`h${level}`, {}, [parseInline(heading[2].trim())]));
      index++;
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push(el("hr", {}));
      index++;
      continue;
    }

    if (BLOCKQUOTE_RE.test(line)) {
      const quoted = [];
      while (index < lines.length && BLOCKQUOTE_RE.test(lines[index])) {
        quoted.push(BLOCKQUOTE_RE.exec(lines[index])[1]);
        index++;
      }
      blocks.push(el("blockquote", {}, [parseInline(quoted.join(" ").trim())]));
      continue;
    }

    if (TABLE_ROW_RE.test(line) && index + 1 < lines.length && TABLE_SEP_RE.test(lines[index + 1])) {
      const rows = [];
      while (index < lines.length && TABLE_ROW_RE.test(lines[index])) {
        rows.push(splitTableRow(lines[index]));
        index++;
      }
      blocks.push(buildTable(rows));
      continue;
    }

    if (LIST_RE.test(line)) {
      const result = parseList(lines, index);
      blocks.push(result.node);
      index = result.next;
      continue;
    }

    const paragraph = [];
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !HEADING_RE.test(lines[index]) &&
      !FENCE_RE.test(lines[index]) &&
      !LIST_RE.test(lines[index]) &&
      !TABLE_ROW_RE.test(lines[index]) &&
      !BLOCKQUOTE_RE.test(lines[index]) &&
      !HR_RE.test(lines[index])
    ) {
      paragraph.push(lines[index].trim());
      index++;
    }
    blocks.push(el("p", {}, [parseInline(paragraph.join(" "))]));
  }

  return blocks;
}

/**
 * Parse a (possibly nested) list starting at `startIndex`.
 * Returns `{ node, next }` where `next` is the first unconsumed line index.
 */
function parseList(lines, startIndex) {
  const first = LIST_RE.exec(lines[startIndex]);
  const baseIndent = first[1].length;
  const ordered = Boolean(first[3]);
  const items = [];
  let index = startIndex;

  while (index < lines.length) {
    const match = LIST_RE.exec(lines[index]);
    if (!match) break;

    const indent = match[1].length;
    if (indent < baseIndent) break;

    if (indent > baseIndent && items.length > 0) {
      const nested = parseList(lines, index);
      const lastItem = items[items.length - 1];
      lastItem.appendChild(nested.node);
      index = nested.next;
      continue;
    }

    const itemLines = [match[4]];
    index++;
    while (index < lines.length) {
      const nextLine = lines[index];
      if (nextLine.trim() === "") {
        index++;
        continue;
      }
      if (LIST_RE.test(nextLine)) break;
      if (HEADING_RE.test(nextLine) || FENCE_RE.test(nextLine) || TABLE_ROW_RE.test(nextLine)) break;
      const nextIndent = nextLine.length - nextLine.trimStart().length;
      if (nextIndent <= baseIndent) break;
      itemLines.push(nextLine.trim());
      index++;
    }

    items.push(el("li", {}, [parseInline(itemLines.join(" ").trim())]));
  }

  return { node: buildList(items, ordered), next: index };
}

/**
 * Boot the viewer: build the tab strip, fetch every blueprint over relative
 * paths, and render the selected document.
 */
export function createBlueprintsViewer(options = {}) {
  const {
    tabRoot,
    docRoot,
    statusRoot,
    files = BLUEPRINT_FILES,
    fetchImpl = globalThis.fetch,
  } = options;

  const cache = new Map();
  let activeId = null;

  function renderStatus(kind, message) {
    replaceChildren(
      statusRoot,
      [
        el("div", { class: `notice notice--${kind}` }, [el("p", { class: "notice__body", text: message })]),
      ],
    );
    statusRoot.hidden = false;
  }

  function hideStatus() {
    statusRoot.hidden = true;
    replaceChildren(statusRoot, []);
  }

  async function loadFile(file) {
    if (cache.has(file.id)) return cache.get(file.id);

    const promise = (async () => {
      const response = await fetchImpl(file.file, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })();

    cache.set(file.id, promise);
    try {
      const text = await promise;
      return text;
    } catch (error) {
      cache.delete(file.id);
      throw error;
    }
  }

  function selectTab(id) {
    activeId = id;
    for (const button of tabRoot.querySelectorAll("button[data-file-id]")) {
      const selected = button.dataset.fileId === id;
      button.setAttribute("aria-selected", selected ? "true" : "false");
      button.tabIndex = selected ? 0 : -1;
    }
  }

  async function show(id) {
    const file = files.find((entry) => entry.id === id);
    if (!file) return;

    selectTab(id);
    hideStatus();
    replaceChildren(docRoot, [el("p", { class: "card__hint", text: "Loading blueprint…" })]);

    try {
      const text = await loadFile(file);
      replaceChildren(docRoot, parseMarkdown(text));
    } catch (error) {
      replaceChildren(docRoot, []);
      renderStatus(
        "error",
        `The ${file.label} blueprint could not be loaded (${error.message}). If you opened this page directly from your file system, browsers block local file reads: serve the folder over HTTP, for example "python3 -m http.server", then reopen ./blueprints.html.`,
      );
    }
  }

  async function init() {
    const tabs = [];
    for (const file of files) {
      const button = el("button", {
        type: "button",
        class: "bp-tab",
        role: "tab",
        "data-file-id": file.id,
        "aria-selected": "false",
        text: file.label,
      });
      button.addEventListener("click", () => show(file.id));
      button.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const siblings = Array.from(tabRoot.querySelectorAll("button[data-file-id]"));
        const position = siblings.indexOf(event.currentTarget);
        const delta = event.key === "ArrowRight" ? 1 : -1;
        const next = siblings[(position + delta + siblings.length) % siblings.length];
        next.focus();
        show(next.dataset.fileId);
      });
      tabs.push(button);
    }
    replaceChildren(tabRoot, tabs);
    tabRoot.setAttribute("role", "tablist");

    // Optional documents (such as the published spec) only get a tab when the
    // static host actually serves them.
    const optional = files.filter((file) => file.optional);
    for (const file of optional) {
      try {
        await loadFile(file);
      } catch {
        cache.delete(file.id);
      }
    }

    const firstRequired = files.find((file) => !file.optional) || files[0];
    await show(firstRequired.id);
  }

  return { init, show, get activeId() { return activeId; } };
}

/** Boot the viewer when the companion page markup is present. */
function autoBoot() {
  const tabRoot = document.getElementById("bp-tabs");
  const docRoot = document.getElementById("bp-doc");
  const statusRoot = document.getElementById("bp-status");
  if (!tabRoot || !docRoot || !statusRoot) return;
  createBlueprintsViewer({ tabRoot, docRoot, statusRoot }).init();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoBoot, { once: true });
  } else {
    autoBoot();
  }
}