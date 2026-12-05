/**
 * Pure layout for the horizontal dendrogram (docs/design-reference/b7-infotree-dendrogram.dc.html).
 * Leaves sit on a 56px row grid with a 28px gap between clusters; each cluster sits at the
 * midpoint of its first and last leaf, and the root at the midpoint of the first and last cluster.
 */

export interface TreeMetrics {
  rowH: number
  clusterGap: number
  rootX: number
  clusterX: number
  leafX: number
  /** Left edge of the leaf rows. */
  listX: number
  /** Width of the SVG. */
  treeW: number
}

/** The mockup's constants (1440 wide). */
export const WIDE: TreeMetrics = {
  rowH: 56,
  clusterGap: 28,
  rootX: 8,
  clusterX: 250,
  leafX: 470,
  listX: 500,
  treeW: 480,
}

/** A narrower tree for 768–1199px, so the rows keep room for their titles. */
export const COMPACT: TreeMetrics = { ...WIDE, clusterX: 230, leafX: 330, listX: 356, treeW: 340 }

export interface LeafLayout {
  cluster: number
  index: number
  /** Centre y of the leaf (and its row). */
  y: number
  /** Top of its row. */
  top: number
  /** Elbow from the cluster node to the leaf. */
  path: string
}

export interface ClusterLayout {
  y: number
  /** Elbow from the root to the cluster node. */
  path: string
  leaves: LeafLayout[]
}

export interface TreeLayout {
  metrics: TreeMetrics
  rootY: number
  /** Baseline of the "ROOT · V.K.S." label: above the root node, or below it if a cluster line runs there. */
  rootLabelY: number
  height: number
  clusters: ClusterLayout[]
  leafCount: number
}

/** Elbow path: down (or up) from (x1, y1) to y2, then across to x2. A level elbow is a plain line. */
export function elbow(x1: number, y1: number, y2: number, x2: number): string {
  return y1 === y2 ? `M${x1} ${y1} H${x2}` : `M${x1} ${y1} V${y2} H${x2}`
}

/** Lays out clusters with the given leaf counts. Every count must be at least 1. */
export function layoutTree(sizes: readonly number[], m: TreeMetrics = WIDE): TreeLayout {
  if (sizes.length === 0 || sizes.some((n) => n < 1)) throw new Error('Every cluster needs at least one leaf')
  let y = 0
  let leafCount = 0
  const partial = sizes.map((n, ci) => {
    if (ci) y += m.clusterGap
    const ys = Array.from({ length: n }, (_, li) => y + m.rowH / 2 + li * m.rowH)
    y += n * m.rowH
    leafCount += n
    const cy = (ys[0] + ys[n - 1]) / 2
    const leaves = ys.map((ly, li) => ({
      cluster: ci,
      index: li,
      y: ly,
      top: ly - m.rowH / 2,
      path: elbow(m.clusterX, cy, ly, m.leafX),
    }))
    return { y: cy, leaves }
  })
  const rootY = (partial[0].y + partial[partial.length - 1].y) / 2
  const clusters = partial.map((c) => ({ ...c, path: elbow(m.rootX, rootY, c.y, m.clusterX) }))
  return { metrics: m, rootY, rootLabelY: rootLabelY(rootY, clusters.map((c) => c.y)), height: y, clusters, leafCount }
}

/**
 * The 11px root label sits 16px above the root node, as in the mockup. If a root → cluster
 * line would run through it, it moves 26px below the node instead.
 */
export function rootLabelY(rootY: number, clusterYs: readonly number[]): number {
  const clear = (top: number, bottom: number) => !clusterYs.some((y) => y >= top && y <= bottom)
  const above = rootY - 16
  const below = rootY + 26
  if (clear(above - 16, above + 8)) return above
  return clear(below - 16, below + 8) ? below : above
}

/** The two paths drawn in infrared when a leaf is hovered: root → cluster, then cluster → leaf. */
export function highlightPaths(layout: TreeLayout, cluster: number, leaf: number): [string, string] | null {
  const c = layout.clusters[cluster]
  const l = c?.leaves[leaf]
  return c && l ? [c.path, l.path] : null
}
