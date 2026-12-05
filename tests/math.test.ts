import { describe, expect, it } from 'vitest'
import {
  clamp,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  mapRange,
  smoothstep,
} from '../src/utils/math'

describe('clamp', () => {
  it('defaults to 0..1', () => {
    expect(clamp(-1)).toBe(0)
    expect(clamp(0.4)).toBe(0.4)
    expect(clamp(2)).toBe(1)
  })
  it('respects custom bounds', () => {
    expect(clamp(15, 0, 10)).toBe(10)
    expect(clamp(-15, -10, 10)).toBe(-10)
  })
})

describe('lerp', () => {
  it('interpolates', () => {
    expect(lerp(0, 10, 0)).toBe(0)
    expect(lerp(0, 10, 0.5)).toBe(5)
    expect(lerp(0, 10, 1)).toBe(10)
  })
})

describe('mapRange', () => {
  it('maps and clamps', () => {
    expect(mapRange(5, 0, 10, 0, 100)).toBe(50)
    expect(mapRange(20, 0, 10, 0, 100)).toBe(100)
    expect(mapRange(-5, 0, 10, 0, 100)).toBe(0)
  })
  it('can extrapolate when unclamped', () => {
    expect(mapRange(20, 0, 10, 0, 100, false)).toBe(200)
  })
  it('handles a zero-width input range', () => {
    expect(mapRange(3, 1, 1, 7, 9)).toBe(7)
  })
})

describe('smoothstep', () => {
  it('matches GLSL at key points', () => {
    expect(smoothstep(0, 1, -1)).toBe(0)
    expect(smoothstep(0, 1, 0.5)).toBe(0.5)
    expect(smoothstep(0, 1, 2)).toBe(1)
  })
  it('handles equal edges', () => {
    expect(smoothstep(1, 1, 0.5)).toBe(0)
    expect(smoothstep(1, 1, 1)).toBe(1)
  })
})

describe('easing', () => {
  it('fixes endpoints and is monotonic', () => {
    for (const ease of [easeInOutCubic, easeOutCubic]) {
      expect(ease(0)).toBe(0)
      expect(ease(1)).toBe(1)
      let prev = -Infinity
      for (let t = 0; t <= 1; t += 0.05) {
        const v = ease(t)
        expect(v).toBeGreaterThanOrEqual(prev)
        prev = v
      }
    }
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5)
  })
})
