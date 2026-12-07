import { describe, expect, it } from 'vitest'
import rawDots from '../public/portrait/portrait-dots.json?raw'
import { parseDots, type DotsFile } from '../src/portrait/dots'
import {
  CARD, FLAT, RELIEF, TILT, cardShadow, cardTransform, depthFromSize, dotDepth, easeTilt, flySwing, levelBrightness,
  tiltEnabled, tiltFromOrientation, tiltFromPointer, tiltSettled,
} from '../src/portrait/depth'
import { vertexShader } from '../src/portrait/shaders'

const deg = (r: number) => (r * 180) / Math.PI

describe('dot depth', () => {
  it('brighter is nearer, monotonic, within the relief', () => {
    let prev = -Infinity
    for (let l = 1; l <= 15; l++) {
      const z = dotDepth(l)
      expect(z).toBeGreaterThan(prev)
      expect(Math.abs(z)).toBeLessThanOrEqual(RELIEF.depth / 2 + 1e-9)
      prev = z
    }
    expect(levelBrightness(0)).toBe(0)
    expect(levelBrightness(15)).toBe(1)
  })
  it('depthFromSize clamps and handles a zero max', () => {
    expect(depthFromSize(5, 0)).toBe(0)
    expect(depthFromSize(9, 1)).toBeCloseTo(RELIEF.depth / 2)
  })
  it('parseDots gives every dot a depth that follows its size', () => {
    const g = parseDots(JSON.parse(rawDots) as DotsFile)
    expect(g.depths.length).toBe(g.count)
    const small = g.sizes.indexOf(Math.min(...g.sizes))
    const big = g.sizes.indexOf(Math.max(...g.sizes))
    expect(g.depths[big]).toBeGreaterThan(g.depths[small])
    expect(g.depths.every((z) => Number.isFinite(z))).toBe(true)
  })
})

describe('tilt from pointer', () => {
  it('is flat at the centre and capped at maxDeg', () => {
    expect(tiltFromPointer(0.5, 0.5)).toEqual({ x: -0, y: 0 })
    const t = tiltFromPointer(1, 1)
    expect(deg(t.y)).toBeCloseTo(TILT.maxDeg)
    expect(deg(t.x)).toBeCloseTo(-TILT.maxDeg)
  })
  it('clamps pointers outside the section', () => {
    expect(tiltFromPointer(9, -9)).toEqual(tiltFromPointer(1, 0))
  })
  it('ignores NaN', () => {
    expect(tiltFromPointer(NaN, 0.2)).toEqual(FLAT)
  })
})

describe('tilt from orientation', () => {
  it('neutral and clamped', () => {
    expect(deg(tiltFromOrientation(TILT.orientRest, 0).y)).toBeCloseTo(0)
    expect(deg(tiltFromOrientation(200, 90).y)).toBeCloseTo(TILT.maxDeg)
    expect(deg(tiltFromOrientation(-90, -90).y)).toBeCloseTo(-TILT.maxDeg)
  })
  it('null readings are flat', () => {
    expect(tiltFromOrientation(null, null)).toEqual(FLAT)
    expect(tiltFromOrientation(10, NaN)).toEqual(FLAT)
  })
})

describe('easing and hold', () => {
  it('moves toward the target without overshoot and settles', () => {
    let t = FLAT
    const target = { x: 0.1, y: -0.12 }
    for (let i = 0; i < 6; i++) {
      const n = easeTilt(t, target, 16)
      expect(Math.abs(n.y)).toBeGreaterThan(Math.abs(t.y))
      expect(Math.abs(n.y)).toBeLessThanOrEqual(0.12)
      t = n
    }
    for (let i = 0; i < 200; i++) t = easeTilt(t, target, 16)
    expect(tiltSettled(t, target)).toBe(true)
  })
  it('is frame-rate independent', () => {
    const a = easeTilt(easeTilt(FLAT, { x: 1, y: 1 }, 8), { x: 1, y: 1 }, 8)
    const b = easeTilt(FLAT, { x: 1, y: 1 }, 16)
    expect(a.x).toBeCloseTo(b.x)
  })
})

describe('card tilt css', () => {
  it('flat tilt has zero rotation and no shadow alpha', () => {
    expect(cardTransform(FLAT)).toContain(`perspective(${CARD.perspective}px) rotateX(0.000deg) rotateY(0.000deg)`)
    expect(cardShadow(FLAT)).toContain('rgba(18,18,18,0.000)')
  })
  it('rotation is capped at maxDeg', () => {
    const m = cardTransform(tiltFromPointer(5, -5)).match(/rotateX\((-?[\d.]+)deg\) rotateY\((-?[\d.]+)deg\)/)!
    expect(Math.abs(+m[1])).toBeCloseTo(TILT.maxDeg, 2)
    expect(Math.abs(+m[2])).toBeCloseTo(TILT.maxDeg, 2)
  })
  it('shadow falls opposite the tilt and grows with it', () => {
    const right = cardShadow(tiltFromPointer(1, 0.5)) // pointer right
    expect(parseFloat(right)).toBeLessThan(0)
    const left = cardShadow(tiltFromPointer(0, 0.5))
    expect(parseFloat(left)).toBeGreaterThan(0)
    const alpha = (v: string) => +v.match(/rgba\(18,18,18,([\d.]+)\)/)![1]
    expect(alpha(cardShadow(tiltFromPointer(1, 0.5)))).toBeGreaterThan(alpha(cardShadow(tiltFromPointer(0.6, 0.5))))
    expect(alpha(cardShadow(tiltFromPointer(1, 0.5)))).toBeLessThanOrEqual(CARD.shadowAlpha + 1e-9)
  })
})

describe('reduced-motion gating', () => {
  it('no tilt or swing when reduced', () => {
    expect(tiltEnabled(true, true)).toBe(false)
    expect(tiltEnabled(false, false)).toBe(false)
    expect(tiltEnabled(false, true)).toBe(true)
    expect(flySwing(0, false)).toBe(0)
  })
  it('fly swing is largest at noise and gone when assembled', () => {
    expect(flySwing(0, true)).toBeGreaterThan(flySwing(0.5, true))
    expect(flySwing(1, true)).toBe(0)
    expect(flySwing(2, true)).toBe(0)
  })
})

describe('shader wiring', () => {
  it('declares the swing uniforms and relief z; dots never hold after landing', () => {
    expect(vertexShader).not.toContain('uHold')
    for (const n of ['uRot', 'uAspect']) expect(vertexShader).toContain(n)
    expect(vertexShader).toContain('position.z')
  })
})
