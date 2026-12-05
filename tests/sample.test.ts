import { describe, expect, it } from 'vitest'
import { samplePointsFromImage, type ImageLike } from '../src/particles/targets/sample'
import { fitScale } from '../src/particles/targets/name'
import { createNoiseTargets } from '../src/particles/targets/noise'
import { createSphereShellTargets } from '../src/particles/targets/latent'
import { mulberry32 } from '../src/utils/random'

/** RGBA image with alpha 255 wherever `filled(x, y)` is true. */
function makeImage(width: number, height: number, filled: (x: number, y: number) => boolean): ImageLike {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (filled(x, y)) data[(y * width + x) * 4 + 3] = 255
    }
  }
  return { width, height, data }
}

// A 40x10 bar inside a 100x50 image: aspect 0.25.
const bar = makeImage(100, 50, (x, y) => x >= 30 && x < 70 && y >= 20 && y < 30)

describe('samplePointsFromImage', () => {
  it('returns exactly N points', () => {
    for (const n of [1, 100, 400, 5000]) {
      const s = samplePointsFromImage(bar, n, mulberry32(1), { worldWidth: 4 })
      expect(s.positions.length).toBe(n * 3)
    }
  })

  it('keeps every point inside the world bounds', () => {
    const depth = 0.5
    const s = samplePointsFromImage(bar, 5000, mulberry32(2), { worldWidth: 4, depth })
    expect(s.width).toBe(4)
    expect(s.height).toBeCloseTo(1)
    for (let i = 0; i < 5000; i++) {
      const [x, y, z] = s.positions.subarray(i * 3, i * 3 + 3)
      expect(Math.abs(x)).toBeLessThanOrEqual(2 + 1e-6)
      expect(Math.abs(y)).toBeLessThanOrEqual(0.5 + 1e-6)
      expect(Math.abs(z)).toBeLessThanOrEqual(depth / 2 + 1e-6)
    }
  })

  it('centres the shape on the origin', () => {
    const s = samplePointsFromImage(bar, 4000, mulberry32(3), { worldWidth: 4 })
    let sx = 0
    let sy = 0
    for (let i = 0; i < 4000; i++) {
      sx += s.positions[i * 3]
      sy += s.positions[i * 3 + 1]
    }
    expect(Math.abs(sx / 4000)).toBeLessThan(0.05)
    expect(Math.abs(sy / 4000)).toBeLessThan(0.02)
  })

  it('flips y so the top of the image is up', () => {
    // Filled only in the top-left and bottom-right corners.
    const img = makeImage(10, 10, (x, y) => (x < 2 && y < 2) || (x >= 8 && y >= 8))
    const s = samplePointsFromImage(img, 200, mulberry32(4), { worldWidth: 1 })
    for (let i = 0; i < 200; i++) {
      const x = s.positions[i * 3]
      const y = s.positions[i * 3 + 1]
      if (x < 0) expect(y).toBeGreaterThan(0)
      else expect(y).toBeLessThan(0)
    }
  })

  it('is deterministic per seed', () => {
    const a = samplePointsFromImage(bar, 1000, mulberry32(42), { worldWidth: 4, depth: 0.1 })
    const b = samplePointsFromImage(bar, 1000, mulberry32(42), { worldWidth: 4, depth: 0.1 })
    const c = samplePointsFromImage(bar, 1000, mulberry32(43), { worldWidth: 4, depth: 0.1 })
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions))
    expect(Array.from(a.positions)).not.toEqual(Array.from(c.positions))
  })

  it('uses unique pixels when there are enough', () => {
    const s = samplePointsFromImage(bar, 400, mulberry32(5), { worldWidth: 40 })
    // worldWidth 40 over 40 px: one unit per pixel, so floor() recovers the pixel.
    const pixels = new Set<string>()
    for (let i = 0; i < 400; i++) {
      pixels.add(`${Math.floor(s.positions[i * 3])},${Math.floor(s.positions[i * 3 + 1])}`)
    }
    expect(pixels.size).toBe(400)
  })

  it('samples with replacement when N exceeds the filled pixels', () => {
    const tiny = makeImage(4, 4, (x, y) => x === 1 && y === 1)
    const s = samplePointsFromImage(tiny, 50, mulberry32(6), { worldWidth: 1 })
    expect(s.positions.length).toBe(150)
    expect(s.positions.every((v) => Number.isFinite(v))).toBe(true)
  })

  it('handles an empty image', () => {
    const empty = makeImage(20, 20, () => false)
    const s = samplePointsFromImage(empty, 10, mulberry32(7), { worldWidth: 1 })
    expect(s.positions.length).toBe(30)
    expect(s.positions.every((v) => v === 0)).toBe(true)
    expect(s.width).toBe(0)
    expect(s.height).toBe(0)
  })

  it('handles N = 0 and a zero-size image', () => {
    expect(samplePointsFromImage(bar, 0, mulberry32(8), { worldWidth: 1 }).positions.length).toBe(0)
    const none = samplePointsFromImage({ width: 0, height: 0, data: [] }, 5, mulberry32(8), {
      worldWidth: 1,
    })
    expect(none.positions.length).toBe(15)
  })

  it('respects the alpha threshold', () => {
    const faint = { width: 2, height: 1, data: [0, 0, 0, 50, 0, 0, 0, 255] }
    const s = samplePointsFromImage(faint, 20, mulberry32(9), { worldWidth: 1, threshold: 128 })
    // Only the right pixel counts, so the box is that single (square) pixel.
    expect(s.height).toBe(1)
  })
})

describe('fitScale', () => {
  it('is width-limited for wide text on a narrow screen', () => {
    expect(fitScale(4, 10, 0.4, 0.9, 0.5)).toBeCloseTo(3.6)
  })
  it('is height-limited on a short, wide screen', () => {
    // byWidth = 18, byHeight = 2 * 0.5 / 0.4 = 2.5
    expect(fitScale(20, 2, 0.4, 0.9, 0.5)).toBeCloseTo(2.5)
  })
  it('falls back to width with no aspect', () => {
    expect(fitScale(10, 5, 0, 0.5, 0.5)).toBe(5)
  })
})

describe('noise and latent targets', () => {
  it('noise targets fill the box deterministically', () => {
    const box = { x: 2, y: 1, z: 0.5 }
    const a = createNoiseTargets(1000, 42, box)
    expect(a.length).toBe(3000)
    expect(Array.from(a)).toEqual(Array.from(createNoiseTargets(1000, 42, box)))
    expect(Array.from(a)).not.toEqual(Array.from(createNoiseTargets(1000, 43, box)))
    for (let i = 0; i < 1000; i++) {
      expect(Math.abs(a[i * 3])).toBeLessThanOrEqual(2)
      expect(Math.abs(a[i * 3 + 1])).toBeLessThanOrEqual(1)
      expect(Math.abs(a[i * 3 + 2])).toBeLessThanOrEqual(0.5)
    }
  })
  it('latent placeholder lies on a sphere shell', () => {
    const a = createSphereShellTargets(500, 1, 3)
    for (let i = 0; i < 500; i++) {
      expect(Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2])).toBeCloseTo(3, 4)
    }
  })
})
