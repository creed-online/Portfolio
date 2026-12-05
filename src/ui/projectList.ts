import type { EmbeddedData, EmbeddedProject } from '../data/projects'
import type { ClusterStyle } from '../latent/clusters'

export type ListMode = 'interactive' | 'static'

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

/**
 * Real HTML list of every item, grouped by cluster. Used three ways:
 * - 'interactive': visually hidden buttons that drive the 3D explorer for keyboard users;
 * - 'static': the visible no-WebGL fallback (title, summary, stack, links);
 * - both: crawlable text for SEO.
 * Returns the buttons by item index ('interactive') so the explorer can focus them.
 */
export function renderProjectList(
  container: HTMLElement,
  data: EmbeddedData,
  styles: Map<number, ClusterStyle>,
  mode: ListMode,
  onSelect?: (index: number, button: HTMLButtonElement) => void,
  onFocus?: (index: number | null) => void,
): HTMLButtonElement[] {
  container.replaceChildren()
  const buttons: HTMLButtonElement[] = []
  for (const cluster of data.clusters) {
    const style = styles.get(cluster.id)
    const members = data.items.map((it, i) => [it, i] as const).filter(([it]) => it.cluster === cluster.id)
    if (members.length === 0) continue

    const group = el('section', 'projects__group')
    const heading = el('h4', 'projects__cluster')
    const glyph = el('span', 'glyph', style?.glyph ?? '•')
    glyph.setAttribute('aria-hidden', 'true')
    if (style) glyph.style.color = style.color
    heading.append(glyph, ` ${cluster.name}`)
    group.append(heading)

    const list = el('ul', 'projects__list')
    for (const [item, index] of members) {
      const li = el('li', 'projects__item')
      if (mode === 'interactive') {
        const button = el('button', 'projects__button', item.title)
        button.type = 'button'
        button.setAttribute('aria-haspopup', 'dialog')
        button.setAttribute('aria-controls', 'project-panel')
        button.addEventListener('click', () => onSelect?.(index, button))
        button.addEventListener('focus', () => onFocus?.(index))
        button.addEventListener('blur', () => onFocus?.(null))
        buttons[index] = button
        li.append(button)
      } else {
        li.append(
          el('h5', 'projects__name', item.title),
          el('p', 'projects__summary', item.summary),
          el('p', 'projects__stack', item.tags.join(' / ')),
        )
        const links = linkNodes(item)
        if (links.length > 0) {
          const p = el('p', 'projects__links')
          p.append(...links)
          li.append(p)
        }
      }
      list.append(li)
    }
    group.append(list)
    container.append(group)
  }
  return buttons
}

/** Legend: glyph + name per cluster, so meaning never depends on hue alone. */
export function renderLegend(container: HTMLElement, data: EmbeddedData, styles: Map<number, ClusterStyle>): void {
  container.replaceChildren()
  for (const cluster of data.clusters) {
    const style = styles.get(cluster.id)
    const li = el('li', 'legend__item')
    const glyph = el('span', 'glyph', style?.glyph ?? '•')
    glyph.setAttribute('aria-hidden', 'true')
    if (style) glyph.style.color = style.color
    li.append(glyph, el('span', 'legend__name', cluster.name), el('span', 'legend__count', String(cluster.size)))
    container.append(li)
  }
}
