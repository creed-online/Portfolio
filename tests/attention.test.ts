import { describe, expect, it } from 'vitest'
import {
  arcPath, clampToEdge, describeRelated, formatScore, rowEnd, scoreStyle, scoreT, startPoint, validateAttention,
} from '../src/attention/math'

describe('score mapping', () => {
  it('is monotonic and bounded', () => {
    expect(scoreT(0)).toBe(0)
    expect(scoreT(1)).toBe(1)
    expect(scoreStyle(0.5).width).toBeGreaterThan(scoreStyle(0.2).width)
    expect(scoreStyle(0.5).opacity).toBeGreaterThan(scoreStyle(0.2).opacity)
    const hi = scoreStyle(0.9)
    expect(hi.width).toBeLessThanOrEqual(2.41)
    expect(hi.opacity).toBeLessThanOrEqual(0.91)
    expect(scoreStyle(-1).opacity).toBeGreaterThan(0.2)
  })
  it('formats scores to two places', () => {
    expect(formatScore(0.6249)).toBe('0.62')
    expect(formatScore(0.5)).toBe('0.50')
  })
})

describe('arcs', () => {
  it('starts and ends on the points and bows to the left of travel', () => {
    const d = arcPath({ x: 0, y: 0 }, { x: 100, y: 0 })
    expect(d).toBe('M0,0 Q50,-22 100,0')
    expect(arcPath({ x: 100, y: 0 }, { x: 0, y: 0 })).toBe('M100,0 Q50,22 0,0')
  })
  it('does not produce NaN for a zero-length arc', () => {
    expect(arcPath({ x: 5, y: 5 }, { x: 5, y: 5 })).not.toMatch(/NaN/)
  })
})

describe('edge clamping', () => {
  it('leaves on-screen points alone', () => {
    expect(clampToEdge({ x: 300, y: 200 }, 800, 600)).toEqual({ x: 300, y: 200, offscreen: false, angle: 0 })
  })
  it('pins a point above the viewport to the top edge, arrow pointing up', () => {
    const c = clampToEdge({ x: 300, y: -900 }, 800, 600, 26)
    expect(c.offscreen).toBe(true)
    expect(c.y).toBe(26)
    expect(c.x).toBe(300)
    expect(c.angle).toBeCloseTo(-Math.PI / 2)
  })
  it('pins below and to the corner correctly', () => {
    const b = clampToEdge({ x: 300, y: 1500 }, 800, 600, 26)
    expect(b.y).toBe(574)
    expect(b.angle).toBeCloseTo(Math.PI / 2)
    const k = clampToEdge({ x: -50, y: -50 }, 800, 600, 26)
    expect([k.x, k.y]).toEqual([26, 26])
    expect(k.angle).toBeCloseTo((-3 * Math.PI) / 4)
  })
})

describe('anchors', () => {
  const lines = [
    { left: 10, top: 100, right: 210, bottom: 120 },
    { left: 0, top: 120, right: 80, bottom: 140 },
  ]
  it('leaves from the top of the first line for targets above, the foot of the last line otherwise', () => {
    expect(startPoint(lines, { x: 0, y: 0 })).toEqual({ x: 110, y: 100 })
    expect(startPoint(lines, { x: 0, y: 900 })).toEqual({ x: 40, y: 140 })
  })
  it('rows are entered at their left edge, mid height', () => {
    expect(rowEnd({ left: 20, top: 100, right: 500, bottom: 160 })).toEqual({ x: 20, y: 130 })
  })
})

describe('validateAttention', () => {
  const ok = {
    meta: { model: 'm', source: 'computed' },
    phrases: [{ id: 'a', text: 'x', top: [{ id: 'p', score: 0.5 }, { id: 'q', score: 0.3 }] }],
  }
  it('accepts well-formed data', () => {
    expect(validateAttention(ok, new Set(['p', 'q']))?.phrases[0].top).toHaveLength(2)
  })
  it('rejects bad shapes, unknown ids, unsorted or out-of-range scores', () => {
    expect(validateAttention(null)).toBeNull()
    expect(validateAttention({ ...ok, phrases: [] })).toBeNull()
    expect(validateAttention(ok, new Set(['p']))).toBeNull()
    const bad = (top: unknown) => ({ ...ok, phrases: [{ id: 'a', text: 'x', top }] })
    expect(validateAttention(bad([{ id: 'p', score: 0.1 }, { id: 'q', score: 0.3 }]))).toBeNull()
    expect(validateAttention(bad([{ id: 'p', score: 2 }]))).toBeNull()
    expect(validateAttention(bad([{ id: 'p', score: NaN }]))).toBeNull()
    expect(validateAttention(bad([]))).toBeNull()
    expect(validateAttention(bad(Array(4).fill({ id: 'p', score: 0.1 })))).toBeNull()
    expect(validateAttention({ ...ok, phrases: [ok.phrases[0], ok.phrases[0]] })).toBeNull()
  })
  it('describes related items for screen readers', () => {
    expect(describeRelated(['spok1', 'ARGOES'])).toBe('related: spok1, ARGOES')
    expect(describeRelated([])).toBe('')
  })
})
