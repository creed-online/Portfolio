/**
 * DOM and SVG for the Infotree (docs/design-reference/b7-infotree-dendrogram.dc.html).
 * Two variants share the data and the highlight logic:
 * - `renderDendrogram`: the horizontal tree with leaf rows on the right (main page, ≥ 768px)
 * - `renderVertical`: the vertical tree (/links, and the main page below 768px)
 * Leaves are real links in DOM order; the drawing is decoration and is aria-hidden.
 * Hover and focus only swap classes and attributes (see `wireHighlight`), nothing re-renders.
 */
import { isExternal, leafArrow, type InfoCluster, type InfoLeaf } from './data'
import { highlightPaths, layoutTree, type TreeLayout, type TreeMetrics } from './layout'

const SVG_NS = 'http://www.w3.org/2000/svg'
const ROOT_LABEL = 'ROOT · V.K.S.'

type Attrs = Record<string, string | number>

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  attrs: Attrs = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  if (text !== undefined) node.textContent = text
  return node
}

function svg(tag: string, attrs: Attrs = {}, text?: string): SVGElement {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v))
  if (text !== undefined) node.textContent = text
  return node
}

export const leafKey = (cluster: number, leaf: number): string => `${cluster}-${leaf}`

/** A leaf link with the attributes both variants share. */
function leafLink(leaf: InfoLeaf, ci: number, li: number, className: string): HTMLAnchorElement {
  const a = el('a', className, { href: leaf.href, 'data-leaf': leafKey(ci, li), 'data-hl': `l${leafKey(ci, li)}` })
  a.classList.add(`is-${leaf.kind}`)
  if (leaf.primary) a.classList.add('is-primary')
  if (isExternal(leaf.href)) {
    a.target = '_blank'
    a.rel = 'noopener'
  }
  return a
}

/** Mono caption under the tree, with the "preferred channel" legend. */
export function captionText(clusters: readonly InfoCluster[]): string {
  const leaves = clusters.reduce((n, c) => n + c.leaves.length, 0)
  return `Fig. 2 — ward linkage over ${leaves} leaves · ${clusters.length} clusters`
}

export function renderCaption(clusters: readonly InfoCluster[], text = captionText(clusters)): HTMLElement {
  const p = el('p', 'it-caption')
  const legend = el('span', 'it-caption__legend')
  legend.append(el('span', 'it-caption__dot', { 'aria-hidden': 'true' }), 'preferred channel')
  p.append(el('span', '', {}, text), legend)
  return p
}

/** Horizontal dendrogram: axis row, SVG tree, leaf rows. Returns the layout used. */
export function renderDendrogram(host: HTMLElement, clusters: readonly InfoCluster[], metrics: TreeMetrics): TreeLayout {
  const layout = layoutTree(
    clusters.map((c) => c.leaves.length),
    metrics,
  )
  const m = metrics
  const H = layout.height

  const axis = el('div', 'it-axis', { 'aria-hidden': 'true' })
  const tick = (text: string, x: number, mod: string) =>
    el('span', `it-axis__tick it-axis__tick--${mod}`, { style: `left:${x}px` }, text)
  axis.append(
    tick('d = 1.0', m.rootX, 'root'),
    tick('0.5', m.clusterX, 'mid'),
    tick('0', m.leafX, 'mid'),
    tick('Leaf', m.listX, 'leaf'),
    el('span', 'it-axis__tick it-axis__tick--end', {}, 'linkage distance ←'),
  )

  const plot = el('div', 'it-plot', { style: `height:${H}px` })
  const tree = svg('svg', {
    class: 'it-svg',
    width: m.treeW,
    height: H,
    viewBox: `0 0 ${m.treeW} ${H}`,
    'aria-hidden': 'true',
    focusable: 'false',
  })
  const edges = svg('g', { class: 'it-edges' })
  for (const c of layout.clusters) edges.append(svg('path', { d: c.path }))
  for (const c of layout.clusters) for (const l of c.leaves) edges.append(svg('path', { d: l.path }))
  const hot = svg('g', { class: 'it-hot', 'data-hot': '' })
  hot.append(svg('path', { d: '' }), svg('path', { d: '' }))
  tree.append(edges, hot)
  tree.append(
    svg('rect', { class: 'it-root', 'data-hl': 'root', x: m.rootX - 7, y: layout.rootY - 7, width: 14, height: 14 }),
    // Starts right of the trunk so the vertical line doesn't cross the text.
    svg('text', { class: 'it-svg__label', x: m.rootX + 12, y: layout.rootLabelY }, ROOT_LABEL),
  )
  layout.clusters.forEach((c, ci) => {
    tree.append(
      svg('circle', { class: 'it-cnode', 'data-hl': `c${ci}`, cx: m.clusterX, cy: c.y, r: 6 }),
      svg(
        'text',
        { class: 'it-svg__label', x: m.clusterX - 14, y: c.y - 10, 'text-anchor': 'end' },
        `${clusters[ci].key}. ${clusters[ci].name.toUpperCase()}`,
      ),
    )
  })
  layout.clusters.forEach((c, ci) => {
    c.leaves.forEach((l, li) => {
      const leaf = clusters[ci].leaves[li]
      const cls = ['it-lnode', `is-${leaf.kind}`, leaf.primary ? 'is-primary' : ''].filter(Boolean).join(' ')
      tree.append(svg('circle', { class: cls, 'data-hl': `l${leafKey(ci, li)}`, cx: m.leafX, cy: l.y, r: 5 }))
    })
  })
  plot.append(tree)

  layout.clusters.forEach((c, ci) => {
    const cluster = clusters[ci]
    const ul = el('ul', 'it-rows', { 'aria-label': `${cluster.key}. ${cluster.name}` })
    c.leaves.forEach((l, li) => {
      const leaf = cluster.leaves[li]
      const a = leafLink(leaf, ci, li, 'it-row')
      a.style.top = `${l.top}px`
      a.style.left = `${m.listX}px`
      a.style.height = `${m.rowH}px`
      const title = el('span', 'it-row__title')
      title.append(el('span', '', {}, leaf.title))
      a.append(
        el('span', 'it-row__idx', {}, `${cluster.key}.${li + 1}`),
        title,
        el('span', 'it-row__meta', {}, leaf.meta),
        el('span', 'it-row__arrow', { 'aria-hidden': 'true' }, leafArrow(leaf)),
      )
      const li_ = el('li')
      li_.append(a)
      ul.append(li_)
    })
    plot.append(ul)
  })

  host.replaceChildren(axis, plot, renderCaption(clusters))
  host.dataset.variant = 'dendrogram'
  return layout
}

export interface VerticalOptions {
  /** Heading level for the cluster labels (2 on /links under the h1, 3 inside a section). */
  headingLevel?: 2 | 3
  /** Caption under the tree. */
  caption?: string
}

/** Vertical tree: root row, clusters on an ink trunk, leaves with elbow connectors. */
export function renderVertical(host: HTMLElement, clusters: readonly InfoCluster[], opts: VerticalOptions = {}): void {
  const root = el('p', 'itv-root', { 'data-hl': 'root' })
  root.append(el('span', 'itv-root__sq', { 'aria-hidden': 'true' }), ROOT_LABEL)
  root.setAttribute('aria-hidden', 'true')
  const trunk = el('div', 'itv-trunk')
  clusters.forEach((cluster, ci) => {
    const box = el('div', 'itv-cluster', { 'data-hl': `c${ci}` })
    const label = el(opts.headingLevel === 2 ? 'h2' : 'h3', 'itv-cluster__label')
    label.append(el('span', 'itv-cluster__dot', { 'aria-hidden': 'true' }), `${cluster.key}. ${cluster.name}`)
    const ul = el('ul', 'itv-leaves')
    cluster.leaves.forEach((leaf, li) => {
      const a = leafLink(leaf, ci, li, 'itv-leaf')
      const text = el('span', 'itv-leaf__text')
      text.append(el('span', 'itv-leaf__title', {}, leaf.title), el('span', 'itv-leaf__meta', {}, leaf.meta))
      a.append(
        el('span', 'itv-leaf__elbow', { 'aria-hidden': 'true' }),
        el('span', 'itv-leaf__node', { 'aria-hidden': 'true' }),
        text,
        el('span', 'itv-leaf__arrow', { 'aria-hidden': 'true' }, leafArrow(leaf)),
      )
      const item = el('li')
      item.append(a)
      ul.append(item)
    })
    box.append(el('span', 'itv-cluster__tick', { 'aria-hidden': 'true' }), label, ul)
    trunk.append(box)
  })
  host.replaceChildren(root, trunk, renderCaption(clusters, opts.caption))
  host.dataset.variant = 'vertical'
}

/** Parses a `data-leaf` key ("1-3") back to indices. */
export function parseLeafKey(key: string | null | undefined): [number, number] | null {
  const m = key ? /^(\d+)-(\d+)$/.exec(key) : null
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** The `data-hl` tokens lit for an active leaf: the root, its cluster, and the leaf. */
export function highlightTokens(cluster: number, leaf: number): string[] {
  return ['root', `c${cluster}`, `l${leafKey(cluster, leaf)}`]
}

export interface HighlightHandle {
  /** Clears the current highlight (call after a re-render). */
  reset(): void
}

/**
 * Event delegation on `host`: hovering or focusing a `[data-leaf]` link adds `is-on` to the
 * elements whose `data-hl` matches (root, cluster, leaf) and to the link itself. In the
 * dendrogram the two `[data-hot]` paths get the root → cluster → leaf path on top.
 */
export function wireHighlight(host: HTMLElement, getLayout: () => TreeLayout | null = () => null): HighlightHandle {
  let hovered: string | null = null
  let focused: string | null = null
  let active: string | null = null
  let lit: Element[] = []

  const leafOf = (t: EventTarget | null): string | null => {
    if (!(t instanceof Element) || !host.contains(t)) return null
    return t.closest<HTMLElement>('[data-leaf]')?.dataset.leaf ?? null
  }

  const apply = (key: string | null) => {
    for (const node of lit) node.classList.remove('is-on')
    lit = []
    const hot = host.querySelector('[data-hot]')
    const at = parseLeafKey(key)
    if (at) {
      const sel = highlightTokens(...at)
        .map((t) => `[data-hl="${t}"]`)
        .join(',')
      lit = Array.from(host.querySelectorAll(sel))
      for (const node of lit) node.classList.add('is-on')
      const layout = getLayout()
      const paths = layout ? highlightPaths(layout, ...at) : null
      if (hot && paths) {
        hot.querySelectorAll('path').forEach((p, i) => p.setAttribute('d', paths[i] ?? ''))
        hot.classList.add('is-on')
        lit.push(hot)
      }
    }
    host.classList.toggle('has-active', Boolean(at))
  }

  const update = () => {
    const next = hovered ?? focused
    if (next === active) return
    active = next
    apply(active)
  }

  host.addEventListener('pointerover', (e) => {
    hovered = leafOf(e.target)
    update()
  })
  host.addEventListener('pointerout', (e) => {
    // A tap keeps the branch lit until the next tap or the navigation.
    if (e.pointerType === 'touch') return
    hovered = leafOf(e.relatedTarget)
    update()
  })
  host.addEventListener('focusin', (e) => {
    focused = leafOf(e.target)
    update()
  })
  host.addEventListener('focusout', (e) => {
    focused = leafOf(e.relatedTarget)
    update()
  })

  return {
    reset() {
      hovered = focused = active = null
      lit = []
      host.classList.remove('has-active')
    },
  }
}
