// Coarse dot grid (public/portrait/portrait-dots.json, written by scripts/halftone.py) and the
// per-dot noise each dot flies in from. Pure: no DOM, no three.js.

import { depthFromSize } from './depth'

/** On-disk format. rows[r][c] is a hex level 0-15 (0 = no dot); odd rows shift half a cell. */
export interface DotsFile {
  cols: number
  /** Grid height in cell units (cropH / cellWidth). */
  hr: number
  /** Crop size in source pixels [w, h]. */
  aspect: [number, number]
  rows: string[]
}

export interface DotGrid {
  count: number
  /** Width / height of the crop. */
  aspect: number
  /** Dot centres in frame fractions, [x0, y0, x1, y1, ...]; (0, 0) is top-left. */
  targets: Float32Array
  /** Dot diameters as a fraction of the frame width. */
  sizes: Float32Array
  /** Relief z per dot (frame widths): brighter / larger = nearer. See depth.ts. */
  depths: Float32Array
}

/** Diameter of a level-`lvl` dot as a fraction of the frame width (matches the mockup). */
export function dotDiameter(lvl: number, cols: number): number {
  return ((lvl / 15) * 1.1) / cols
}

export function parseDots(file: DotsFile): DotGrid {
  const { cols, hr, rows } = file
  if (!(cols > 0) || !(hr > 0) || !Array.isArray(rows)) throw new Error('portrait: bad dots file')
  const xs: number[] = []
  const ys: number[] = []
  const ds: number[] = []
  rows.forEach((row, r) => {
    const off = r % 2 ? 0.5 : 0
    for (let c = 0; c < row.length && c < cols; c++) {
      const lvl = parseInt(row[c], 16)
      if (!lvl) continue
      xs.push((c + off + 0.5) / cols)
      ys.push((r + 0.5) / hr)
      ds.push(dotDiameter(lvl, cols))
    }
  })
  const count = xs.length
  const targets = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    targets[i * 2] = xs[i]
    targets[i * 2 + 1] = ys[i]
  }
  const [w, h] = file.aspect
  const sizes = Float32Array.from(ds)
  const maxSize = dotDiameter(15, cols)
  const depths = new Float32Array(count)
  for (let i = 0; i < count; i++) depths[i] = depthFromSize(sizes[i], maxSize)
  return { count, aspect: w > 0 && h > 0 ? w / h : cols / hr, targets, sizes, depths }
}

/** Small, fast, seedable PRNG (same algorithm as src/utils/random; kept local so this module stands alone). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const SCATTER = {
  /** Start x/y range in frame fractions: wider than the frame so dots fly in from outside. */
  min: -0.3,
  max: 1.3,
  /** Start depth range; positive is toward the viewer (bigger), negative away (smaller). */
  zMin: -1.2,
  zMax: 0.8,
  /** Per-dot start delay range in seconds (mockup: 0-0.9s). */
  maxDelay: 0.9,
} as const

export interface Scatter {
  /** [x, y, z] per dot: x/y in frame fractions, z in depth units (see SCATTER). */
  starts: Float32Array
  /** Seconds before each dot starts flying. */
  delays: Float32Array
  /** 0..2π phase for the noise wobble. */
  phases: Float32Array
}

export function makeScatter(count: number, seed = 7): Scatter {
  const rng = mulberry32(seed)
  const span = SCATTER.max - SCATTER.min
  const starts = new Float32Array(count * 3)
  const delays = new Float32Array(count)
  const phases = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    starts[i * 3] = SCATTER.min + rng() * span
    starts[i * 3 + 1] = SCATTER.min + rng() * span
    starts[i * 3 + 2] = SCATTER.zMin + rng() * (SCATTER.zMax - SCATTER.zMin)
    delays[i] = rng() * SCATTER.maxDelay
    phases[i] = rng() * Math.PI * 2
  }
  return { starts, delays, phases }
}
