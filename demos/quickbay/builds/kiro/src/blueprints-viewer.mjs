// Blueprints viewer: pure Markdown block parser plus a DOM renderer built only with createElement and text nodes.
import { el } from "./dom.mjs";

export const DOCS = [
  { id: "vision", tab: "L1 Vision", file: "./docs/blueprints/rsb-vision.md" },
  { id: "structure", tab: "L2 Structure", file: "./docs/blueprints/rsb-structure.md" },
  { id: "catalog", tab: "L3 Catalog", file: "./docs/blueprints/rsb-detail-catalog.md" },
  { id: "scheduler", tab: "L3 Scheduler", file: "./docs/blueprints/rsb-detail-scheduler.md" },
  { id: "storage", tab: "L3 Storage", file: "./docs/blueprints/rsb-detail-storage.md" },
  { id: "ui", tab: "L3 UI", file: "./docs/blueprints/rsb-detail-ui.md" },
];
export const PUBLISHED = { id: "pub", tab: "PUB Published Spec", file: "./docs/published.md", optional: true };

const LIST_RE = /^(\s*)(\d+\.|[-*])\s+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** Splits inline text into plain, bold, and code segments. */
export function parseInline(text) {
  const out = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ type: "text", text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: "code", text: m[1] });
    else out.push({ type: "bold", text: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function buildList(lines) {
  const first = LIST_RE.exec(lines[0]);
  const root = { ordered: /\d/.test(first[2]), items: [] };
  const stack = [{ indent: first[1].length, list: root }];
  for (const line of lines) {
    const m = LIST_RE.exec(line);
    if (!m) {
      const last = stack[stack.length - 1].list.items.at(-1);
      if (last) last.text += ` ${line.trim()}`;
      continue;
    }
    const indent = m[1].length;
    while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
    let top = stack[stack.length - 1];
    if (indent > top.indent) {
      const parent = top.list.items.at(-1);
      if (parent) {
        const child = { ordered: /\d/.test(m[2]), items: [] };
        parent.children.push(child);
        top = { indent, list: child };
        stack.push(top);
      }
    }
    top.list.items.push({ text: m[3], children: [] });
  }
  return root;
}

/** Parses Markdown text into block nodes: heading, paragraph, list, table, rule. */
export function parseMarkdown(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") { i++; continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { blocks.push({ type: "heading", level: h[1].length, text: h[2].trim() }); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { blocks.push({ type: "rule" }); i++; continue; }
    if (line.trim().startsWith("|") && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1])) {
      const header = splitRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) { rows.push(splitRow(lines[i])); i++; }
      blocks.push({ type: "table", header, rows });
      continue;
    }
    if (LIST_RE.test(line)) {
      const group = [];
      while (i < lines.length && lines[i].trim() !== "" && (LIST_RE.test(lines[i]) || /^\s+\S/.test(lines[i]))) {
        group.push(lines[i]);
        i++;
      }
      blocks.push({ type: "list", list: buildList(group) });
      continue;
    }
    const para = [];
    while (
      i < lines.length && lines[i].trim() !== "" && !/^#{1,6}\s/.test(lines[i]) &&
      !LIST_RE.test(lines[i]) && !lines[i].trim().startsWith("|")
    ) { para.push(lines[i].trim()); i++; }
    if (para.length === 0) { para.push(lines[i].trim()); i++; }
    blocks.push({ type: "paragraph", text: para.join(" ") });
  }
  return blocks;
}

function renderInline(text) {
  return parseInline(text).map((seg) => {
    if (seg.type === "code") return el("code", {}, seg.text);
    if (seg.type === "bold") return el("strong", {}, seg.text);
    return seg.text;
  });
}

function renderList(list) {
  return el(
    list.ordered ? "ol" : "ul",
    {},
    list.items.map((item) => el("li", {}, [renderInline(item.text), item.children.map(renderList)])),
  );
}

/** Converts parsed blocks into DOM nodes. Heading levels shift down one so the page keeps a single h1. */
export function renderBlocks(blocks) {
  return blocks.map((b) => {
    if (b.type === "heading") return el(`h${Math.min(b.level + 1, 6)}`, {}, renderInline(b.text));
    if (b.type === "paragraph") return el("p", {}, renderInline(b.text));
    if (b.type === "list") return renderList(b.list);
    if (b.type === "rule") return el("hr");
    return el("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": "Table" }, [
      el("table", { class: "md-table" }, [
        el("thead", {}, el("tr", {}, b.header.map((c) => el("th", { scope: "col" }, renderInline(c))))),
        el("tbody", {}, b.rows.map((r) => el("tr", {}, r.map((c) => el("td", {}, renderInline(c)))))),
      ]),
    ]);
  });
}

export function renderMarkdown(source) {
  return renderBlocks(parseMarkdown(source));
}

async function fetchDoc(doc) {
  const res = await fetch(doc.file);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export function startViewer() {
  const tabs = document.getElementById("viewer-tabs");
  const panel = document.getElementById("viewer-panel");
  const announcer = document.getElementById("live-announcer");
  const cache = new Map();
  let docs = [...DOCS];
  let active = docs[0].id;

  function announce(msg) { announcer.textContent = msg; }

  function showError(doc, err) {
    const isFile = globalThis.location?.protocol === "file:";
    panel.replaceChildren(
      el("div", { class: "notice notice-error", role: "alert" }, [
        el("p", {}, `Could not load ${doc.tab} (${err.message}). Check your connection and try again.`),
        isFile
          ? el("p", {}, "This page was opened from a file. Browsers block local file requests, so serve the folder with any static web server (for example, python3 -m http.server) and open it over http.")
          : null,
        el("button", { type: "button", class: "btn btn-primary", onclick: () => select(doc.id) }, "Retry"),
      ]),
    );
  }

  async function select(id) {
    active = id;
    const doc = docs.find((d) => d.id === id);
    for (const b of tabs.querySelectorAll("button")) {
      if (b.dataset.doc === id) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    panel.setAttribute("aria-busy", "true");
    try {
      if (!cache.has(id)) cache.set(id, await fetchDoc(doc));
      panel.replaceChildren(...renderMarkdown(cache.get(id)));
      announce(`${doc.tab} loaded.`);
    } catch (err) {
      showError(doc, err);
      announce(`${doc.tab} failed to load.`);
    }
    panel.setAttribute("aria-busy", "false");
  }

  function buildTabs() {
    tabs.replaceChildren(
      ...docs.map((d) => el("button", { type: "button", class: "tab", "data-doc": d.id, onclick: () => select(d.id) }, d.tab)),
    );
  }

  buildTabs();
  select(active);
  fetchDoc(PUBLISHED).then((text) => {
    cache.set(PUBLISHED.id, text);
    docs = [...DOCS, PUBLISHED];
    buildTabs();
    select(active);
  }).catch(() => {});
}

if (typeof document !== "undefined" && document.getElementById("viewer-panel")) startViewer();
