import { el } from './dom.mjs'

const layers = [
  ['vision', 'L1 · Vision'], ['structure', 'L2 · Structure'],
  ['detail-catalog', 'L3 · Catalog'], ['detail-scheduler', 'L3 · Scheduler'],
  ['detail-storage', 'L3 · Storage'], ['detail-ui', 'L3 · UI'],
  ['published', 'PUB · Published Spec']
]

function inline(text) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((token, index) => {
    if (!(index % 2)) return token
    if (token.startsWith('`')) return el('code', {}, token.slice(1, -1))
    return el('strong', {}, token.slice(2, -2))
  })
}

function cells(line) {
  return line.trim().slice(1, -1).split('|').map(cell => cell.trim())
}

export function renderMarkdown(source) {
  const lines = source.split(/\r?\n/)
  const blocks = []
  const lists = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const item = lines[i].match(/^(\s*)(\d+\.|[-*+])\s+(.+)/)
    if (item) {
      const indent = item[1].length
      const kind = item[2].endsWith('.') ? 'ol' : 'ul'
      while (lists.length && lists.at(-1).indent > indent) lists.pop()
      if (lists.at(-1)?.indent === indent && lists.at(-1).kind !== kind) lists.pop()
      if (lists.at(-1)?.indent !== indent) {
        const list = el(kind)
        if (lists.length) lists.at(-1).list.lastElementChild.append(list)
        else blocks.push(list)
        lists.push({ indent, kind, list })
      }
      lists.at(-1).list.append(el('li', {}, inline(item[3])))
      continue
    }
    lists.length = 0
    const heading = line.match(/^(#{1,6})\s+(.+)/)
    if (heading) {
      blocks.push(el('h' + Math.min(6, heading[1].length + 1), {}, inline(heading[2])))
    } else if (/^\|.*\|$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const row = (line, tag) => el('tr', {}, cells(line).map(value => el(tag, {}, inline(value))))
      const body = el('tbody')
      i++
      while (/^\s*\|.*\|\s*$/.test(lines[i + 1])) body.append(row(lines[++i], 'td'))
      blocks.push(el('table', {}, [el('thead', {}, row(line, 'th')), body]))
    } else {
      blocks.push(el('p', {}, inline(line)))
    }
  }
  return blocks
}

async function openLayer() {
  const article = document.querySelector('article')
  const id = layers.find(([key]) => location.hash === '#' + key)?.[0] ?? 'vision'
  for (const link of document.querySelectorAll('nav a')) {
    link.setAttribute('aria-current', link.hash === '#' + id ? 'page' : 'false')
  }
  article.textContent = 'Loading blueprint…'
  const hash = location.hash
  try {
    const path = id === 'published' ? './docs/published.md' : './docs/blueprints/rsb-' + id + '.md'
    const response = await fetch(path)
    if (!response.ok) throw Error()
    const text = await response.text()
    if (location.hash === hash) article.replaceChildren(...renderMarkdown(text))
  } catch {
    if (location.hash === hash) article.replaceChildren(
      el('p', { role: 'alert' }, 'Could not load this document. Check your connection or serve the project over HTTP instead of file://.'),
      el('button', { onclick: openLayer }, 'Retry'))
  }
  if (location.hash === hash && hash) document.querySelector('main').focus()
}

document.querySelector('nav').replaceChildren(...layers.map(([id, label]) => el('a', { href: '#' + id }, label)))
window.addEventListener('hashchange', openLayer)
openLayer()
