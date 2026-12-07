import { describe, expect, it } from 'vitest'
import {
  PLATE_MAX_PX, TRAIL_FLOOR, TRAIL_LIFE_MS, TRAIL_TAU_MS, capDpr, decayFactor, easeTo, fibreHeight, lightDirection, needsFrame,
  paperFeatures, plateOffset, plateTokens, plateTarget, rng, scrollVelocity, springAtRest, stampStrength, stepSpring, trailSize, type Spring,
} from '../src/paper/math'

describe('plates', () => {
  it('drift follows scroll direction and is capped at a few px', () => {
    expect(plateTarget(1200)).toBeGreaterThan(0)
    expect(plateTarget(-1200)).toBeLessThan(0)
    expect(plateTarget(1e6)).toBe(PLATE_MAX_PX)
    expect(plateTarget(-1e6)).toBe(-PLATE_MAX_PX)
    expect(plateTarget(0)).toBe(0)
    expect(plateTarget(1200, 0.6)).toBeCloseTo(plateTarget(1200) * 0.6)
  })
  it('spring moves towards the target and returns to register', () => {
    let s: Spring = { pos: 0, vel: 0 }
    for (let i = 0; i < 20; i++) s = stepSpring(s, 3, 1 / 60)
    expect(s.pos).toBeGreaterThan(1)
    for (let i = 0; i < 120; i++) s = stepSpring(s, 0, 1 / 60)
    expect(springAtRest(s, 0)).toBe(true)
  })
  it('caps a long frame (tab switch) so the spring cannot explode', () => {
    const s = stepSpring({ pos: 0, vel: 0 }, 3, 5)
    expect(Math.abs(s.pos)).toBeLessThan(1.5)
  })
  it('scroll velocity and offset', () => {
    expect(scrollVelocity(10, 20)).toBe(500)
    expect(scrollVelocity(10, 0)).toBe(0)
    expect(plateOffset(2)).toEqual({ x: 0.8, y: 2 })
  })
})

describe('trail', () => {
  it('fades to ~5% in about a second and is frame-rate independent', () => {
    expect(decayFactor(1000)).toBeCloseTo(Math.exp(-1000 / TRAIL_TAU_MS))
    expect(decayFactor(1000)).toBeLessThan(0.06)
    let a = 1
    for (let i = 0; i < 60; i++) a *= decayFactor(1000 / 60)
    let b = 1
    for (let i = 0; i < 30; i++) b *= decayFactor(1000 / 30)
    expect(a).toBeCloseTo(b, 6)
    expect(TRAIL_FLOOR).toBeGreaterThan(0)
  })
  it('stamp strength scales with speed and ignores crawling', () => {
    expect(stampStrength(1, 100)).toBe(0)
    expect(stampStrength(10, 0)).toBe(0)
    expect(stampStrength(40, 16)).toBeGreaterThan(stampStrength(10, 16))
    expect(stampStrength(500, 16)).toBe(1)
  })
  it('caps DPR at 1.5 and survives junk', () => {
    expect(capDpr(3)).toBe(1.5)
    expect(capDpr(2)).toBe(1.5)
    expect(capDpr(1)).toBe(1)
    expect(capDpr(0.5)).toBe(1)
    expect(capDpr(NaN)).toBe(1)
  })
  it('trail texture is small and keeps the aspect', () => {
    const t = trailSize(1920, 1080)
    expect(t.w).toBe(480)
    expect(Math.abs(t.w / t.h - 1920 / 1080)).toBeLessThan(0.01)
    expect(trailSize(300, 200)).toEqual({ w: 300, h: 200 })
  })
  it('stops the loop when nothing is left to draw', () => {
    expect(needsFrame(100, 0, true)).toBe(true)
    expect(needsFrame(TRAIL_LIFE_MS + 1, 0, true)).toBe(false)
    expect(needsFrame(TRAIL_LIFE_MS + 1, 0, false)).toBe(true)
  })
})

describe('light', () => {
  it('points from the viewport centre at the pointer, unit length', () => {
    const d = lightDirection(1000, 300, 800, 600)
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1)
    expect(d.x).toBeGreaterThan(0)
    expect(d.y).toBeCloseTo(0)
    expect(lightDirection(0, 300, 800, 600).x).toBeLessThan(0)
  })
  it('falls back to the default lamp at the centre', () => {
    expect(lightDirection(400, 300, 800, 600)).toEqual({ x: -0.6, y: -0.8 })
  })
  it('eases without overshooting', () => {
    const v = easeTo(0, 10, 16)
    expect(v).toBeGreaterThan(0)
    expect(v).toBeLessThan(10)
  })
})

describe('feature gating', () => {
  const on = { reducedMotion: false, finePointer: true, hasWebGL2: true }
  it('desktop gets everything', () => {
    expect(paperFeatures(on)).toEqual({ plates: true, plateGain: 1, light: true, gl: true, trail: true })
  })
  it('reduced motion turns it all off', () => {
    expect(paperFeatures({ ...on, reducedMotion: true })).toEqual({ plates: false, plateGain: 0, light: false, gl: false, trail: false })
  })
  it('forced colours turns it all off', () => {
    expect(paperFeatures({ ...on, forcedColors: true })).toEqual({ plates: false, plateGain: 0, light: false, gl: false, trail: false })
  })
  it('splits heading text into words with their trailing space', () => {
    expect(plateTokens('The work, ')).toEqual([{ word: 'The', space: ' ' }, { word: 'work,', space: ' ' }])
    expect(plateTokens('  ')).toEqual([])
    expect(plateTokens('.')).toEqual([{ word: '.', space: '' }])
  })
  it('touch keeps only gentle plates', () => {
    const f = paperFeatures({ ...on, finePointer: false })
    expect(f.plates).toBe(true)
    expect(f.plateGain).toBeLessThan(1)
    expect(f.gl || f.trail || f.light).toBe(false)
  })
  it('no WebGL2 leaves plates and light, no canvas', () => {
    const f = paperFeatures({ ...on, hasWebGL2: false })
    expect(f).toMatchObject({ plates: true, light: true, gl: false, trail: false })
  })
})

describe('fibre height map', () => {
  it('is deterministic, full range and tiles seamlessly', () => {
    const a = fibreHeight(64, 3)
    const b = fibreHeight(64, 3)
    expect(Array.from(a)).toEqual(Array.from(b))
    expect(Math.min(...a)).toBe(0)
    expect(Math.max(...a)).toBe(255)
    // Wrapped operations only: edge-to-edge steps are no bigger than interior steps on average.
    let edge = 0
    let inner = 0
    for (let y = 0; y < 64; y++) {
      edge += Math.abs(a[y * 64] - a[y * 64 + 63])
      inner += Math.abs(a[y * 64 + 31] - a[y * 64 + 32])
    }
    expect(edge / 64).toBeLessThan((inner / 64) * 1.8 + 8)
  })
  it('prng is in [0,1)', () => {
    const r = rng(1)
    for (let i = 0; i < 100; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})
