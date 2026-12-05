import { NOISE_VOLUME } from '../../config'
import { mulberry32, randRange } from '../../utils/random'

export interface Extents {
  x: number
  y: number
  z: number
}

/** `count` random points in a box with half extents `extents`, deterministic per seed. */
export function createNoiseTargets(
  count: number,
  seed: number,
  extents: Extents = NOISE_VOLUME,
): Float32Array {
  const rng = mulberry32(seed)
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    out[i * 3] = randRange(rng, -extents.x, extents.x)
    out[i * 3 + 1] = randRange(rng, -extents.y, extents.y)
    out[i * 3 + 2] = randRange(rng, -extents.z, extents.z)
  }
  return out
}

/**
 * Noise half extents scaled to the visible view at z = 0, so portrait phones get a
 * tall, narrow volume instead of one that is mostly off-screen.
 */
export function noiseExtents(
  viewWidth: number,
  viewHeight: number,
  fill: { x: number; y: number; depth: number } = { x: 0.55, y: 0.6, depth: 5 },
): Extents {
  return {
    x: Math.max(0, viewWidth) * fill.x,
    y: Math.max(0, viewHeight) * fill.y,
    z: fill.depth,
  }
}
