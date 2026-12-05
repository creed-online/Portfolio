type Vec3 = [number, number, number]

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
