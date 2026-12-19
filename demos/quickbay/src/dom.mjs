/**
 * QuickBay Auto Service — Shared XSS-Safe DOM & Phone Link Helpers (Seam S4 / detail.ui-7.2)
 * Builds DOM trees strictly with document.createElement, textContent, and setAttribute (zero innerHTML).
 */

/**
 * Strips all characters outside [0-9+] and validates >= 7 digits before building a tel: href.
 * Rejects any URI scheme prefix (such as javascript:) and returns null when fewer than 7 digits remain.
 * @param {string} phone
 * @returns {string | null}
 */
export function sanitizeTelHref(phone) {
  if (typeof phone !== "string") return null;
  const trimmed = phone.trim();
  if (!trimmed || /^[a-z]+:/i.test(trimmed)) return null;
  const leadingPlus = trimmed.startsWith("+");
  const digitsOnly = trimmed.replace(/[^0-9]/g, "");
  if (digitsOnly.length < 7) return null;
  if (leadingPlus) {
    return `tel:+${digitsOnly}`;
  }
  if (digitsOnly.length === 10) {
    return `tel:+1${digitsOnly}`;
  }
  if (digitsOnly.length === 11 && digitsOnly.startsWith("1")) {
    return `tel:+${digitsOnly}`;
  }
  return `tel:${digitsOnly}`;
}

/**
 * Validates that a generated phone href strictly matches tel:+?[0-9]{7,16}.
 * @param {unknown} href
 * @returns {boolean}
 */
export function isSafePhoneHref(href) {
  return typeof href === "string" && /^tel:\+?[0-9]{7,16}$/.test(href);
}

/**
 * Constructs a DOM element strictly via document.createElement, textContent, and setAttribute.
 * Never touches innerHTML or any HTML string parser.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {Array<Node | string | null | undefined | false> | Node | string} [children]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "className") node.className = String(v);
    else if (k === "textContent") node.textContent = String(v);
    else if (k === "value") node.value = String(v);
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
