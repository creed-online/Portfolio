/**
 * Main-page #infotree section. Loaded with a dynamic import from src/main.ts.
 * ≥ 1200px: the mockup's dendrogram; 768–1199px: a narrower dendrogram; < 768px: the vertical
 * tree from /links. The variant is redrawn only when a breakpoint is crossed.
 */
import './infotree.css'
import { INFOTREE, type InfoCluster } from './data'
import { COMPACT, WIDE, type TreeLayout } from './layout'
import { renderDendrogram, renderVertical, wireHighlight } from './render'

export type Variant = 'wide' | 'compact' | 'vertical'

export function mountInfotree(host: HTMLElement, clusters: readonly InfoCluster[] = INFOTREE): void {
  const narrow = matchMedia('(max-width: 767px)')
  const medium = matchMedia('(max-width: 1199px)')
  let layout: TreeLayout | null = null
  let variant: Variant | null = null
  const highlight = wireHighlight(host, () => layout)

  const draw = () => {
    const next: Variant = narrow.matches ? 'vertical' : medium.matches ? 'compact' : 'wide'
    if (next === variant) return
    variant = next
    highlight.reset()
    if (next === 'vertical') {
      layout = null
      renderVertical(host, clusters, { headingLevel: 3 })
    } else {
      layout = renderDendrogram(host, clusters, next === 'wide' ? WIDE : COMPACT)
    }
  }
  narrow.addEventListener('change', draw)
  medium.addEventListener('change', draw)
  draw()
}
