/** Seeded pseudo-random helpers. Same seed, same sequence, on every machine. */

export type Rng = () => number

/** mulberry32: tiny, fast 32-bit PRNG. Returns values in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randRange(rng: Rng, min: number, max: number): number {
  return min + (max - min) * rng()
}

export function randInt(rng: Rng, min: number, maxExclusive: number): number {
  return Math.floor(randRange(rng, min, maxExclusive))
}

/** Standard normal sample (Box-Muller). */
export function gaussian(rng: Rng, mean = 0, stdDev = 1): number {
  let u = 0
  while (u === 0) u = rng()
  const v = rng()
  return mean + stdDev * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** Uniform point on the surface of a sphere. */
export function pointOnSphere(rng: Rng, radius = 1): [number, number, number] {
  const z = 2 * rng() - 1
  const phi = 2 * Math.PI * rng()
  const r = Math.sqrt(1 - z * z)
  return [radius * r * Math.cos(phi), radius * r * Math.sin(phi), radius * z]
}

/** Uniform point inside a sphere (volume). */
export function pointInSphere(rng: Rng, radius = 1): [number, number, number] {
  const [x, y, z] = pointOnSphere(rng, 1)
  const r = radius * Math.cbrt(rng())
  return [x * r, y * r, z * r]
}

/** A fresh random seed (not seeded itself; used by the "new seed" button). */
export function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 9999)
}
