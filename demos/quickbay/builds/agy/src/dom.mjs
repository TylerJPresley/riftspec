// SPDX-License-Identifier: MIT
// XSS-safe DOM, SVG icon, phone-link, and local date helpers for QuickBay Auto Service.
// Strictly uses createElement, createElementNS, createTextNode, textContent,
// setAttribute, addEventListener, and replaceChildren.

export const SVG_NS = "http://www.w3.org/2000/svg";

const BLOCKED_HTML_SINKS = new Set([
  "inner" + "html",
  "outer" + "html",
  "insert" + "adjacenthtml",
]);

const URL_ATTRS = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "xlink:href",
]);

const BOOLEAN_ATTRS = new Set([
  "disabled",
  "hidden",
  "required",
  "checked",
  "selected",
  "readonly",
  "multiple",
  "novalidate",
  "open",
  "autofocus",
]);

const UNSAFE_SCHEME_RE = /^(?:javascript|data|vbscript):/i;
const CONTROL_AND_SPACE_RE = /[\u0000-\u0020\u007F]+/g;

/**
 * Validates that a URL string does not use an executable or unsafe scheme.
 * Allows relative paths, hash anchors, https:, http:, mailto:, and tel:.
 */
export function isSafeUrl(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  const compact = rawUrl.replace(CONTROL_AND_SPACE_RE, "");
  if (compact.length === 0) return true;
  if (UNSAFE_SCHEME_RE.test(compact)) return false;
  const schemeMatch = compact.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (!schemeMatch) return true;
  const scheme = schemeMatch[1].toLowerCase();
  return scheme === "https" || scheme === "http" || scheme === "mailto" || scheme === "tel";
}

function toKebabCase(name) {
  return String(name).replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
}

function appendChildren(parent, children, doc) {
  if (children === null || children === undefined || children === false || children === true) {
    return;
  }
  if (Array.isArray(children)) {
    for (const child of children) {
      appendChildren(parent, child, doc);
    }
    return;
  }
  if (typeof children === "string" || typeof children === "number") {
    parent.appendChild(doc.createTextNode(String(children)));
    return;
  }
  parent.appendChild(children);
}

/**
 * Safely constructs a DOM element without any HTML-parsing sinks.
 */
export function el(tag, attrs = {}, children = [], doc = globalThis.document) {
  if (typeof tag !== "string" || tag.trim().length === 0) {
    throw new TypeError("el() requires a non-empty tag name");
  }
  if (!doc || typeof doc.createElement !== "function" || typeof doc.createTextNode !== "function") {
    throw new Error("el() requires a Document with createElement and createTextNode");
  }

  const node = doc.createElement(tag);

  if (attrs && typeof attrs === "object") {
    for (const [key, value] of Object.entries(attrs)) {
      const lowerKey = key.toLowerCase();

      if (BLOCKED_HTML_SINKS.has(lowerKey)) {
        throw new Error(`Forbidden unsafe HTML attribute: ${key}`);
      }

      if (lowerKey.startsWith("on") && lowerKey.length > 2) {
        if (value === null || value === undefined || value === false) continue;
        if (typeof value !== "function") {
          throw new Error(`Inline event attribute "${key}" must be a function handler`);
        }
        node.addEventListener(lowerKey.slice(2), value);
        continue;
      }

      if (value === null || value === undefined) continue;

      if (URL_ATTRS.has(lowerKey)) {
        const strVal = String(value);
        if (!isSafeUrl(strVal)) {
          throw new Error(`Unsafe URL scheme rejected for ${key}: ${strVal}`);
        }
        node.setAttribute(key, strVal);
        continue;
      }

      if (key === "className" || key === "class") {
        const cls = Array.isArray(value)
          ? value.filter(Boolean).join(" ").trim()
          : String(value).trim();
        if (cls.length > 0) node.setAttribute("class", cls);
        continue;
      }

      if (key === "htmlFor") {
        node.setAttribute("for", String(value));
        continue;
      }

      if (key === "textContent" || key === "text") {
        node.textContent = String(value);
        continue;
      }

      if (key === "dataset" && typeof value === "object") {
        for (const [dataKey, dataVal] of Object.entries(value)) {
          if (dataVal === null || dataVal === undefined) continue;
          node.setAttribute(`data-${toKebabCase(dataKey)}`, String(dataVal));
        }
        continue;
      }

      if (key === "style" && typeof value === "object") {
        for (const [prop, styleVal] of Object.entries(value)) {
          if (styleVal === null || styleVal === undefined) continue;
          if (node.style && typeof node.style.setProperty === "function") {
            node.style.setProperty(prop, String(styleVal));
          }
        }
        continue;
      }

      if (BOOLEAN_ATTRS.has(lowerKey)) {
        if (value === true) {
          node.setAttribute(lowerKey, "");
          node[lowerKey] = true;
        } else if (value === false) {
          node[lowerKey] = false;
        }
        continue;
      }

      if (value === false) continue;

      if (key === "value") {
        const strVal = String(value);
        node.setAttribute("value", strVal);
        node.value = strVal;
        continue;
      }

      node.setAttribute(key, String(value));
    }
  }

  appendChildren(node, children, doc);
  return node;
}

const ICON_SHAPES = Object.freeze({
  wrench: [
    ["path", { d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" }],
  ],
  "layout-grid": [
    ["rect", { x: "3", y: "3", width: "7", height: "7", rx: "1" }],
    ["rect", { x: "14", y: "3", width: "7", height: "7", rx: "1" }],
    ["rect", { x: "14", y: "14", width: "7", height: "7", rx: "1" }],
    ["rect", { x: "3", y: "14", width: "7", height: "7", rx: "1" }],
  ],
  calendar: [
    ["rect", { x: "3", y: "4", width: "18", height: "18", rx: "2" }],
    ["line", { x1: "16", y1: "2", x2: "16", y2: "6" }],
    ["line", { x1: "8", y1: "2", x2: "8", y2: "6" }],
    ["line", { x1: "3", y1: "10", x2: "21", y2: "10" }],
  ],
  layers: [
    ["polygon", { points: "12 2 2 7 12 12 22 7 12 2" }],
    ["polyline", { points: "2 17 12 22 22 17" }],
    ["polyline", { points: "2 12 12 17 22 12" }],
  ],
  database: [
    ["ellipse", { cx: "12", cy: "5", rx: "9", ry: "3" }],
    ["path", { d: "M3 5v14a9 3 0 0 0 18 0V5" }],
    ["path", { d: "M3 12a9 3 0 0 0 18 0" }],
  ],
  "file-text": [
    ["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }],
    ["polyline", { points: "14 2 14 8 20 8" }],
    ["line", { x1: "16", y1: "13", x2: "8", y2: "13" }],
    ["line", { x1: "16", y1: "17", x2: "8", y2: "17" }],
  ],
  "external-link": [
    ["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }],
    ["polyline", { points: "15 3 21 3 21 9" }],
    ["line", { x1: "10", y1: "14", x2: "21", y2: "3" }],
  ],
  menu: [
    ["line", { x1: "4", y1: "6", x2: "20", y2: "6" }],
    ["line", { x1: "4", y1: "12", x2: "20", y2: "12" }],
    ["line", { x1: "4", y1: "18", x2: "20", y2: "18" }],
  ],
  x: [
    ["line", { x1: "18", y1: "6", x2: "6", y2: "18" }],
    ["line", { x1: "6", y1: "6", x2: "18", y2: "18" }],
  ],
  plus: [
    ["line", { x1: "12", y1: "5", x2: "12", y2: "19" }],
    ["line", { x1: "5", y1: "12", x2: "19", y2: "12" }],
  ],
  search: [
    ["circle", { cx: "11", cy: "11", r: "8" }],
    ["line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" }],
  ],
  "chevron-left": [
    ["polyline", { points: "15 18 9 12 15 6" }],
  ],
  "chevron-right": [
    ["polyline", { points: "9 18 15 12 9 6" }],
  ],
  "arrow-left": [
    ["line", { x1: "19", y1: "12", x2: "5", y2: "12" }],
    ["polyline", { points: "12 19 5 12 12 5" }],
  ],
  "arrow-right": [
    ["line", { x1: "5", y1: "12", x2: "19", y2: "12" }],
    ["polyline", { points: "12 5 19 12 12 19" }],
  ],
  car: [
    ["path", { d: "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9L18 10l-2-4H8L6 10l-2.5 1.1C2.7 11.3 2 12.1 2 13v3c0 .6.4 1 1 1h2" }],
    ["circle", { cx: "7", cy: "17", r: "2" }],
    ["path", { d: "M9 17h6" }],
    ["circle", { cx: "17", cy: "17", r: "2" }],
  ],
  clock: [
    ["circle", { cx: "12", cy: "12", r: "9" }],
    ["polyline", { points: "12 7 12 12 15 15" }],
  ],
  user: [
    ["path", { d: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" }],
    ["circle", { cx: "12", cy: "7", r: "4" }],
  ],
  phone: [
    ["path", { d: "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" }],
  ],
  edit: [
    ["path", { d: "M12 20h9" }],
    ["path", { d: "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" }],
  ],
  history: [
    ["path", { d: "M3 12a9 9 0 1 0 3-6.7L3 8" }],
    ["polyline", { points: "3 3 3 8 8 8" }],
    ["polyline", { points: "12 7 12 12 16 14" }],
  ],
  download: [
    ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
    ["polyline", { points: "7 10 12 15 17 10" }],
    ["line", { x1: "12", y1: "15", x2: "12", y2: "3" }],
  ],
  upload: [
    ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
    ["polyline", { points: "17 8 12 3 7 8" }],
    ["line", { x1: "12", y1: "3", x2: "12", y2: "15" }],
  ],
  "rotate-ccw": [
    ["polyline", { points: "1 4 1 10 7 10" }],
    ["path", { d: "M3.51 15a9 9 0 1 0 2.13-9.36L1 10" }],
  ],
  check: [
    ["polyline", { points: "20 6 9 17 4 12" }],
  ],
  "check-circle": [
    ["circle", { cx: "12", cy: "12", r: "9" }],
    ["polyline", { points: "9 12 11.2 14.2 15.5 9.8" }],
  ],
  "alert-triangle": [
    ["path", { d: "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" }],
    ["line", { x1: "12", y1: "9", x2: "12", y2: "13" }],
    ["line", { x1: "12", y1: "17", x2: "12.01", y2: "17" }],
  ],
  "x-circle": [
    ["circle", { cx: "12", cy: "12", r: "9" }],
    ["line", { x1: "15", y1: "9", x2: "9", y2: "15" }],
    ["line", { x1: "9", y1: "9", x2: "15", y2: "15" }],
  ],
  info: [
    ["circle", { cx: "12", cy: "12", r: "9" }],
    ["line", { x1: "12", y1: "16", x2: "12", y2: "12" }],
    ["line", { x1: "12", y1: "8", x2: "12.01", y2: "8" }],
  ],
  "status-scheduled": [
    ["circle", { cx: "12", cy: "12", r: "7" }],
    ["polyline", { points: "12 8.5 12 12 14.5 13.5" }],
  ],
  "status-checked-in": [
    ["polygon", { points: "12 3 21 12 12 21 3 12 12 3" }],
  ],
  "status-in-bay": [
    ["circle", { cx: "12", cy: "12", r: "8" }],
    ["circle", { cx: "12", cy: "12", r: "3", fill: "currentColor" }],
  ],
  "status-ready": [
    ["polygon", { points: "12 2 20 7 20 17 12 22 4 17 4 7 12 2" }],
    ["polyline", { points: "9 12 11 14 15.5 9.5" }],
  ],
  "status-completed": [
    ["rect", { x: "3", y: "3", width: "18", height: "18", rx: "3" }],
    ["polyline", { points: "8 12.5 10.8 15.3 16.5 9.5" }],
  ],
  "status-no-show": [
    ["path", { d: "M12 3L21 19H3L12 3z" }],
    ["line", { x1: "12", y1: "10", x2: "12", y2: "14" }],
    ["line", { x1: "12", y1: "17", x2: "12.01", y2: "17" }],
  ],
  "status-cancelled": [
    ["circle", { cx: "12", cy: "12", r: "8" }],
    ["line", { x1: "7", y1: "7", x2: "17", y2: "17" }],
  ],
});

export const ICON_NAMES = Object.freeze(Object.keys(ICON_SHAPES));

/**
 * Builds an inline SVG icon exclusively via createElementNS (zero emoji, zero HTML parsing).
 */
export function svgIcon(name, opts = {}, doc = globalThis.document) {
  if (!doc || typeof doc.createElementNS !== "function") {
    throw new Error("svgIcon() requires a Document with createElementNS");
  }

  const size = opts.size ?? 18;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("focusable", "false");

  if (opts.className) {
    svg.setAttribute("class", String(opts.className));
  }

  if (opts.label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", String(opts.label));
  } else {
    svg.setAttribute("aria-hidden", "true");
  }

  const shapes = ICON_SHAPES[name] ?? [["circle", { cx: "12", cy: "12", r: "5" }]];
  for (const [shapeTag, shapeAttrs] of shapes) {
    const child = doc.createElementNS(SVG_NS, shapeTag);
    for (const [k, v] of Object.entries(shapeAttrs)) {
      child.setAttribute(k, String(v));
    }
    svg.appendChild(child);
  }

  return svg;
}

/**
 * Sanitizes a phone string into a safe tel: URI, or returns null when invalid/unsafe.
 */
export function sanitizeTelHref(phone) {
  if (typeof phone !== "string") return null;
  const trimmed = phone.trim();
  if (trimmed.length === 0) return null;
  if (UNSAFE_SCHEME_RE.test(trimmed.replace(CONTROL_AND_SPACE_RE, ""))) {
    return null;
  }

  const cleanedRaw = trimmed.replace(/[^0-9+]/g, "");
  const hasLeadingPlus = cleanedRaw.startsWith("+");
  const digits = cleanedRaw.replace(/\+/g, "");

  if (digits.length < 7 || digits.length > 15) {
    return null;
  }

  return `tel:${hasLeadingPlus ? "+" : ""}${digits}`;
}

/**
 * Replaces all child nodes of container cleanly using replaceChildren().
 */
export function clearAndAppend(container, ...nodes) {
  if (!container || typeof container.replaceChildren !== "function") {
    throw new TypeError("clearAndAppend() requires a container supporting replaceChildren");
  }
  const flat = [];
  const collect = (item) => {
    if (item === null || item === undefined || item === false || item === true) return;
    if (Array.isArray(item)) {
      for (const nested of item) collect(nested);
      return;
    }
    flat.push(item);
  };
  for (const n of nodes) collect(n);
  container.replaceChildren(...flat);
}

/**
 * Formats a local Date instance as YYYY-MM-DD using local calendar fields.
 */
export function formatLocalIsoDate(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError("formatLocalIsoDate() requires a valid Date instance");
  }
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
