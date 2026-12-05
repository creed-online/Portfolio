import { describe, expect, it } from 'vitest'
import { cappedPixelRatio, viewSizeAtDistance } from '../src/core/Engine'
import { PARTICLES, particleCount } from '../src/config'
import { prefersReducedMotion } from '../src/utils/motion'

describe('cappedPixelRatio', () => {
  it('caps at 2 and floors at 1', () => {
    expect(cappedPixelRatio(3)).toBe(2)
    expect(cappedPixelRatio(1.5)).toBe(1.5)
    expect(cappedPixelRatio(0.5)).toBe(1)
    expect(cappedPixelRatio(0)).toBe(1)
  })
})

describe('viewSizeAtDistance', () => {
  it('matches the frustum at 90 degrees', () => {
    const v = viewSizeAtDistance(90, 2, 5)
    expect(v.height).toBeCloseTo(10)
    expect(v.width).toBeCloseTo(20)
  })
})

describe('config', () => {
  it('uses 20k particles on desktop and 5k on mobile', () => {
    expect(particleCount(false)).toBe(PARTICLES.desktop)
    expect(particleCount(true)).toBe(PARTICLES.mobile)
    expect(PARTICLES.desktop).toBe(20000)
    expect(PARTICLES.mobile).toBe(5000)
  })
})

describe('prefersReducedMotion', () => {
  it('is false outside the browser', () => {
    expect(prefersReducedMotion()).toBe(false)
  })
})
