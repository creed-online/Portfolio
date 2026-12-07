import { describe, expect, it } from 'vitest'
import { STEP, blockVisibility, claimMount, createSort, resize, isSettled, nudge, step } from '../src/letterpress/physics'
import { stampText } from '../src/letterpress/stamp'

function run(s: ReturnType<typeof createSort>, seconds: number) {
  let n = 0
  let peakA = 0
  for (let t = 0; t < seconds; t += STEP) {
    peakA = Math.max(peakA, Math.abs(s.a))
    if (!step(s)) break
    n++
  }
  return { steps: n, peakA }
}

describe('letterpress physics', () => {
  it('a resting sort stays put and reports not moving', () => {
    const s = createSort(40, 60)
    expect(isSettled(s)).toBe(true)
    expect(step(s)).toBe(false)
  })

  it('a knock moves a sort, then springs bring it home and it settles exactly', () => {
    const s = createSort(40, 60)
    expect(nudge(s, 100, 100, 70, 100, 600, 0, 80)).toBe(true)
    expect(s.vx).toBeGreaterThan(0)
    const { steps } = run(s, 10)
    expect(steps).toBeGreaterThan(20)
    expect(steps * STEP).toBeLessThan(6)
    expect(isSettled(s)).toBe(true)
    expect([s.x, s.y, s.a]).toEqual([0, 0, 0])
  })

  it('is deterministic', () => {
    const a = createSort(40, 60)
    const b = createSort(40, 60)
    for (const s of [a, b]) {
      nudge(s, 0, 0, -20, 15, 500, -200, 90)
      run(s, 0.5)
    }
    expect(a).toEqual(b)
  })

  it('an off-centre hard hit tips the sort over noticeably', () => {
    const s = createSort(40, 60)
    nudge(s, 0, 0, -15, 25, 900, 0, 80)
    const { peakA } = run(s, 3)
    expect(peakA).toBeGreaterThan(0.4)
  })

  it('heavier sorts are knocked less; out-of-range or slow pointers do nothing', () => {
    const light = createSort(20, 30)
    const heavy = createSort(80, 120)
    nudge(light, 0, 0, -30, 0, 500, 0, 100)
    nudge(heavy, 0, 0, -30, 0, 500, 0, 100)
    expect(light.vx).toBeGreaterThan(heavy.vx)
    const far = createSort(40, 60)
    expect(nudge(far, 0, 0, 500, 500, 500, 0, 100)).toBe(false)
    expect(nudge(far, 0, 0, -10, 0, 5, 0, 100)).toBe(false)
    expect(isSettled(far)).toBe(true)
  })

  it('keeps the tilt bounded', () => {
    const s = createSort(10, 10)
    for (let i = 0; i < 20; i++) nudge(s, 0, 0, -5, 8, 5000, 5000, 100)
    run(s, 2)
    expect(Math.abs(s.a)).toBeLessThanOrEqual(2.4)
  })
})

describe('block visibility', () => {
  it('is zero at rest, grows with a knock and fades back to zero', () => {
    const s = createSort(40, 60)
    expect(blockVisibility(s)).toBe(0)
    nudge(s, 0, 0, -20, 10, 600, 0, 80)
    expect(blockVisibility(s)).toBeGreaterThan(0.3)
    expect(blockVisibility(s)).toBeLessThanOrEqual(1)
    run(s, 10)
    expect(blockVisibility(s)).toBe(0)
  })
})

describe('mount guard and resize', () => {
  it('claims a mount once, even though the marker is set', () => {
    const ds: { letterpress?: string } = {}
    expect(claimMount(ds)).toBe(true)
    expect(ds.letterpress).toBe('1')
    expect(claimMount(ds)).toBe(false)
  })
  it('resize recomputes mass and inertia', () => {
    const s = createSort(20, 30)
    const m = s.mass
    resize(s, 80, 120)
    expect(s.mass).toBeGreaterThan(m)
    expect(s.w).toBe(80)
    expect(s.inertia).toBeCloseTo((80 * 80 + 120 * 120) / 12)
  })
})

describe('stamp', () => {
  it('words the impression', () => {
    expect(stampText(true)).toBe('Copied')
    expect(stampText(false)).toBe('Not copied')
  })
})
