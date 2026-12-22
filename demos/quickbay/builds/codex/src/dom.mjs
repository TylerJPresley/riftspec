export function sanitizeTelHref(phone) {
  const raw = String(phone ?? '').trim()
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 7) return null
  return 'tel:' + (raw.startsWith('+') ? '+' : '') + digits
}

// Attribute names and tag names come from application code.
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue
    if (/^on/i.test(name)) {
      if (typeof value !== 'function') throw new TypeError('Expected event listener')
      node.addEventListener(name.slice(2).toLowerCase(), value)
    } else {
      node.setAttribute(name, value === true ? '' : String(value))
    }
  }
  for (const child of [children].flat(Infinity)) {
    if (child != null && child !== false) node.append(child)
  }
  return node
}
