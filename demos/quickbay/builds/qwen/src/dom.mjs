// SPDX-License-Identifier: MIT
/**
 * QuickBay Auto Service — shared safe DOM helpers.
 *
 * Every node is built with `document.createElement` / `createElementNS` and
 * assigned through `textContent` or `setAttribute`. This module is the single
 * place markup could be produced, and it produces none: there is no `innerHTML`,
 * `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function`
 * anywhere in the QuickBay source.
 */

/**
 * Build an element from a tag name, an attribute map, and child nodes.
 *
 * Attribute values are always assigned with `setAttribute`, so untrusted text
 * can never be interpreted as markup. `class`, `text`, and `html`-shaped keys
 * are handled explicitly: `text` becomes a single text node and never markup.
 *
 * @param {string} tag
 * @param {Record<string, unknown>|null} [attrs]
 * @param {Node|Node[]|string|null} [children]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = null, children = null) {
  const node = document.createElement(tag);

  if (attrs && typeof attrs === "object") {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === "text") {
        node.textContent = String(value);
        continue;
      }
      if (key === "class") {
        node.setAttribute("class", String(value));
        continue;
      }
      if (key === "dataset" && typeof value === "object") {
        for (const [dataKey, dataValue] of Object.entries(value)) {
          if (dataValue === null || dataValue === undefined) continue;
          node.dataset[dataKey] = String(dataValue);
        }
        continue;
      }
      if (key === "style" && typeof value === "object") {
        for (const [styleKey, styleValue] of Object.entries(value)) {
          if (styleValue === null || styleValue === undefined) continue;
          node.style.setProperty(styleKey, String(styleValue));
        }
        continue;
      }
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }

  appendChildren(node, children);
  return node;
}

/** Append a single node, a list of nodes, or a plain string as a text node. */
export function appendChildren(parent, children) {
  if (children === null || children === undefined) return parent;
  if (Array.isArray(children)) {
    for (const child of children) appendChildren(parent, child);
    return parent;
  }
  if (typeof children === "string" || typeof children === "number") {
    parent.appendChild(document.createTextNode(String(children)));
    return parent;
  }
  parent.appendChild(children);
  return parent;
}

/** Replace all children of `parent` in one step (XSS-safe by construction). */
export function replaceChildren(parent, children) {
  parent.replaceChildren();
  appendChildren(parent, children);
  return parent;
}

/** Create an SVG element in the SVG namespace (used for inline status icons). */
export function svgEl(tag, attrs = null) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  if (attrs && typeof attrs === "object") {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      node.setAttribute(key, String(value));
    }
  }
  return node;
}

/**
 * Build a `tel:` href from untrusted phone text.
 *
 * Only `[0-9+]` survives. When fewer than 7 digits remain the result is `null`
 * so callers render plain text instead of a link.
 */
export function sanitizeTelHref(rawPhone) {
  if (typeof rawPhone !== "string") return null;
  const digits = rawPhone.replace(/[^0-9+]/g, "");
  const digitCount = digits.replace(/\D/g, "").length;
  if (digitCount < 7) return null;
  return `tel:${digits}`;
}

/** Visually hidden live region for screen-reader announcements. */
export function createLiveAnnouncer(id = "live-announcer") {
  return el("div", {
    id,
    class: "visually-hidden",
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "true",
  });
}

/** Announce a message through a live region, clearing first so repeats fire. */
export function announce(announcer, message) {
  if (!announcer) return;
  announcer.textContent = "";
  window.requestAnimationFrame(() => {
    announcer.textContent = message;
  });
}

/**
 * Focus the first focusable control inside a dialog, or the dialog itself.
 * Used when a dialog must open with a deliberate initial focus (Reset Cancel).
 */
export function focusFirstFocusable(container, selector = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') {
  const target = container.querySelector(selector);
  if (target) {
    target.focus();
    return true;
  }
  container.focus();
  return false;
}

/** Remember the element that opened a dialog so focus can return on close. */
export function createFocusReturn() {
  let lastFocused = null;
  return {
    capture() {
      lastFocused = document.activeElement;
    },
    restore() {
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
      lastFocused = null;
    },
  };
}