import { CLUSTER_STYLES } from '../config'

export interface ClusterLike {
  id: number
  name: string
}

export interface ClusterStyle {
  id: number
  name: string
  color: string
  glyph: string
  shape: string
}

type Vec3 = [number, number, number]

/**
 * Colour + shape glyph for each cluster. Known names (design.md §2) get their fixed style;
 * the rest take the unused styles in order, cycling if there are more clusters than styles.
 */
export function clusterStyles(clusters: readonly ClusterLike[]): Map<number, ClusterStyle> {
  const out = new Map<number, ClusterStyle>()
  const used = new Set<number>()
  const pending: ClusterLike[] = []
  for (const c of clusters) {
    const idx = CLUSTER_STYLES.findIndex((s) => s.name.toLowerCase() === c.name.toLowerCase())
    if (idx >= 0 && !used.has(idx)) {
      used.add(idx)
      const s = CLUSTER_STYLES[idx]
      out.set(c.id, { id: c.id, name: c.name, color: s.color, glyph: s.glyph, shape: s.shape })
    } else {
      pending.push(c)
    }
  }
  const free = CLUSTER_STYLES.map((_, i) => i).filter((i) => !used.has(i))
  const order = free.length > 0 ? free : CLUSTER_STYLES.map((_, i) => i)
  pending.forEach((c, k) => {
    const s = CLUSTER_STYLES[order[k % order.length]]
    out.set(c.id, { id: c.id, name: c.name, color: s.color, glyph: s.glyph, shape: s.shape })
  })
  return out
}

/** Mean position of each cluster's items, times `scale`. Clusters with no items are skipped. */
export function clusterCentroids(
  items: readonly { position: readonly number[]; cluster: number }[],
  scale = 1,
): Map<number, Vec3> {
  const sums = new Map<number, { x: number; y: number; z: number; n: number }>()
  for (const it of items) {
    const s = sums.get(it.cluster) ?? { x: 0, y: 0, z: 0, n: 0 }
    s.x += it.position[0]
    s.y += it.position[1]
    s.z += it.position[2]
    s.n += 1
    sums.set(it.cluster, s)
  }
  const out = new Map<number, Vec3>()
  for (const [id, s] of sums) out.set(id, [(s.x / s.n) * scale, (s.y / s.n) * scale, (s.z / s.n) * scale])
  return out
}
