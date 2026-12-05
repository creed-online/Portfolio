import type { EmbeddedProject } from '../data/projects'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Project links as anchors (empty links are skipped). */
export function linkNodes(item: EmbeddedProject): HTMLAnchorElement[] {
  const out: HTMLAnchorElement[] = []
  for (const [label, href] of [
    ['demo', item.links.demo],
    ['github', item.links.github],
  ] as const) {
    if (!href) continue
    const a = el('a', 'link', `${label} ↗`)
    a.href = href
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    out.push(a)
  }
  return out
}
