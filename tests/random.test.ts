import { describe, expect, it } from 'vitest'
import {
  gaussian,
  mulberry32,
  pointInSphere,
  pointOnSphere,
  randInt,
  randomSeed,
  randRange,
} from '../src/utils/random'

const take = (rng: () => number, n: number) => Array.from({ length: n }, () => rng())

describe('mulberry32', () => {
  it('is deterministic per seed', () => {
    expect(take(mulberry32(42), 50)).toEqual(take(mulberry32(42), 50))
  })
  it('differs across seeds', () => {
    expect(take(mulberry32(42), 10)).not.toEqual(take(mulberry32(43), 10))
  })
  it('returns values in [0, 1)', () => {
    const rng = mulberry32(7)
    for (let i = 0; i < 10000; i++) {
      const v = rng()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
  it('is roughly uniform', () => {
    const values = take(mulberry32(123), 20000)
    const mean = values.reduce((a, b) => a + b, 0) / values.length
    expect(mean).toBeGreaterThan(0.48)
    expect(mean).toBeLessThan(0.52)
  })
})

describe('range helpers', () => {
  it('randRange stays in range', () => {
    const rng = mulberry32(1)
    for (let i = 0; i < 1000; i++) {
      const v = randRange(rng, -3, 5)
      expect(v).toBeGreaterThanOrEqual(-3)
      expect(v).toBeLessThan(5)
    }
  })
  it('randInt returns integers in [min, max)', () => {
    const rng = mulberry32(2)
    const seen = new Set<number>()
    for (let i = 0; i < 1000; i++) {
      const v = randInt(rng, 0, 4)
      expect(Number.isInteger(v)).toBe(true)
      seen.add(v)
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3])
  })
  it('randomSeed returns a positive integer', () => {
    const s = randomSeed()
    expect(Number.isInteger(s)).toBe(true)
    expect(s).toBeGreaterThan(0)
  })
})

describe('gaussian', () => {
  it('has roughly the requested mean and std dev', () => {
    const rng = mulberry32(9)
    const xs = Array.from({ length: 20000 }, () => gaussian(rng, 2, 3))
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length)
    expect(mean).toBeCloseTo(2, 1)
    expect(sd).toBeGreaterThan(2.85)
    expect(sd).toBeLessThan(3.15)
  })
})

describe('sphere sampling', () => {
  it('pointOnSphere lies on the shell', () => {
    const rng = mulberry32(3)
    for (let i = 0; i < 500; i++) {
      const [x, y, z] = pointOnSphere(rng, 3)
      expect(Math.hypot(x, y, z)).toBeCloseTo(3, 5)
    }
  })
  it('pointInSphere lies inside the ball', () => {
    const rng = mulberry32(4)
    for (let i = 0; i < 500; i++) {
      const [x, y, z] = pointInSphere(rng, 2)
      expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(2 + 1e-9)
    }
  })
})
