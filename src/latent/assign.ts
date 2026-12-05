import { gaussian, mulberry32, pointOnSphere } from '../utils/random'

export interface LatentItem {
  position: readonly number[]
  cluster: number
}

export interface LatentLayoutOptions {
  count: number
  items: readonly LatentItem[]
  seed: number
  /** World units per unit of item.position. */
  cloudScale: number
  /** Desired particles per item knot. */
  perItem: number
  /** Upper bound on the share of particles used for items (0..1). */
  maxItemShare: number
  /** Std-dev of each knot, world units. */
  spread: number
  /** Star shell radii, world units. */
  starInner: number
  starOuter: number
  /** RGB (0..1) per cluster id, and for stars. */
  clusterColor: (cluster: number) => [number, number, number]
  starColor: [number, number, number]
}

export interface LatentLayout {
  /** count * 3 world positions. */
  positions: Float32Array
  /** Item index per particle, or -1 for a background star. */
  item: Float32Array
  /** count * 3 RGB colours: the cluster colour for items, the star colour otherwise. */
  color: Float32Array
  /** Particles per item actually used. Item particles occupy indices [0, perItem * items). */
  perItem: number
}

/** How many particles each item gets, so the total stays within maxItemShare. */
export function particlesPerItem(
  count: number,
  itemCount: number,
  perItem: number,
  maxItemShare: number,
): number {
  if (itemCount <= 0 || count <= 0) return 0
  const budget = Math.floor(count * Math.min(Math.max(maxItemShare, 0), 1))
  return Math.max(0, Math.min(Math.floor(perItem), Math.floor(budget / itemCount)))
}

/**
 * Scene C/D targets for EVERY particle. Item particles sit first (indices
 * [0, perItem * items)), so halving the draw range for performance never drops them.
 * Their targets are small gaussian knots around item.position * cloudScale.
 * All other particles become stars on a thick shell well outside the cloud.
 */
export function assignLatentTargets(options: LatentLayoutOptions): LatentLayout {
  const { count, items, cloudScale, spread, starInner, starOuter } = options
  const rng = mulberry32(options.seed)
  const perItem = particlesPerItem(count, items.length, options.perItem, options.maxItemShare)
  const positions = new Float32Array(count * 3)
  const item = new Float32Array(count).fill(-1)
  const color = new Float32Array(count * 3)

  let i = 0
  items.forEach((it, index) => {
    const [r, g, b] = options.clusterColor(it.cluster)
    const cx = (it.position[0] ?? 0) * cloudScale
    const cy = (it.position[1] ?? 0) * cloudScale
    const cz = (it.position[2] ?? 0) * cloudScale
    for (let k = 0; k < perItem; k++, i++) {
      // The first particle marks the exact point; the rest form the knot.
      const s = k === 0 ? 0 : spread
      positions[i * 3] = cx + gaussian(rng, 0, s)
      positions[i * 3 + 1] = cy + gaussian(rng, 0, s)
      positions[i * 3 + 2] = cz + gaussian(rng, 0, s)
      item[i] = index
      color[i * 3] = r
      color[i * 3 + 1] = g
      color[i * 3 + 2] = b
    }
  })

  const [sr, sg, sb] = options.starColor
  const inner3 = starInner ** 3
  const outer3 = starOuter ** 3
  for (; i < count; i++) {
    // Uniform in the shell volume.
    const radius = Math.cbrt(inner3 + (outer3 - inner3) * rng())
    const [x, y, z] = pointOnSphere(rng, radius)
    positions[i * 3] = x
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = z
    color[i * 3] = sr
    color[i * 3 + 1] = sg
    color[i * 3 + 2] = sb
  }

  return { positions, item, color, perItem }
}

/** Largest distance from the origin of any item (times scale), plus a margin for the knots. */
export function cloudRadius(items: readonly LatentItem[], scale: number, spread = 0): number {
  let max = 0
  for (const it of items) {
    const [x = 0, y = 0, z = 0] = it.position
    max = Math.max(max, Math.hypot(x, y, z) * scale)
  }
  return max + spread * 3
}
