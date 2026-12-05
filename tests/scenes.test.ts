import { describe, expect, it } from 'vitest'
import { computeSceneRanges, formatSceneIndex, scenePhase, type SectionLayout } from '../src/scroll/scenes'
import { QualityGovernor } from '../src/core/quality'
import { damp } from '../src/utils/math'

// design.md §5 with a 1000px viewport: hero 300vh, C 150vh, D 200vh, E 100vh.
const vh = 1000
const layout: SectionLayout = {
  hero: { top: 0, height: 3000 },
  transition: { top: 3000, height: 1500 },
  explorer: { top: 4500, height: 2000 },
  about: { top: 6500, height: 1000 },
}
const maxScroll = 7500 - vh
const r = computeSceneRanges(layout, vh, maxScroll)

describe('computeSceneRanges', () => {
  it('chains the scenes without gaps', () => {
    expect(r.denoise).toEqual([0, 2000])
    expect(r.transition).toEqual([2000, 3500])
    expect(r.explorer).toEqual([3500, 5500])
    expect(r.about).toEqual([5500, 6500])
  })

  it('matches PRD §3 percentages within a few points', () => {
    const pct = (v: number) => v / maxScroll
    expect(pct(r.denoise[1])).toBeCloseTo(0.31, 1)
    expect(pct(r.explorer[1])).toBeCloseTo(0.85, 2)
  })

  it('caps ranges to the scrollable length', () => {
    const short = computeSceneRanges(layout, vh, 6000)
    expect(short.about[1]).toBe(6000)
    expect(short.about[0]).toBeLessThanOrEqual(short.about[1])
  })
})

describe('scenePhase', () => {
  it('denoises over the hero and holds the name', () => {
    expect(scenePhase(0, r).p1).toBe(0)
    expect(scenePhase(900, r).p1).toBeCloseTo(0.5)
    expect(scenePhase(1900, r).p1).toBe(1)
    expect(scenePhase(1900, r).p2).toBe(0)
  })

  it('runs the transition, then the explorer, then settles', () => {
    expect(scenePhase(2750, r).p2).toBeCloseTo(0.5)
    expect(scenePhase(3500, r).p2).toBe(1)
    expect(scenePhase(6000, r).p3).toBeCloseTo(0.5)
    expect(scenePhase(6500, r).p3).toBe(1)
  })

  it('reports the scene index', () => {
    expect(scenePhase(0, r).scene).toBe(1)
    expect(scenePhase(500, r).scene).toBe(2)
    expect(scenePhase(2500, r).scene).toBe(3)
    expect(scenePhase(4000, r).scene).toBe(4)
    expect(scenePhase(4000, r).explorerActive).toBe(true)
    expect(scenePhase(6000, r).scene).toBe(5)
    expect(scenePhase(6000, r).explorerActive).toBe(false)
  })

  it('snaps at thresholds with reduced motion', () => {
    expect(scenePhase(0, r, true).p1).toBe(1)
    expect(scenePhase(0, r, true).scene).toBe(2)
    expect(scenePhase(2600, r, true).p2).toBe(0)
    expect(scenePhase(2800, r, true).p2).toBe(1)
    expect(scenePhase(6100, r, true).p3).toBe(1)
  })

  it('formats the HUD index', () => {
    expect(formatSceneIndex(4)).toBe('04 / 05')
  })
})

describe('damp', () => {
  it('moves toward the target and never overshoots', () => {
    const v = damp(0, 1, 10, 0.016)
    expect(v).toBeGreaterThan(0)
    expect(v).toBeLessThan(1)
    expect(damp(0, 1, 10, 10)).toBeCloseTo(1)
    expect(damp(0.3, 1, 10, 0)).toBe(0.3)
  })
  it('is frame-rate independent', () => {
    let a = 0
    for (let i = 0; i < 2; i++) a = damp(a, 1, 5, 0.05)
    expect(a).toBeCloseTo(damp(0, 1, 5, 0.1))
  })
})

describe('QualityGovernor', () => {
  const opts = { slowFrameMs: 20, sustainSeconds: 2, warmupSeconds: 1 }

  it('stays at full quality on fast frames', () => {
    const q = new QualityGovernor(opts)
    for (let i = 0; i < 600; i++) expect(q.sample(1 / 60)).toBeNull()
    expect(q.level).toBe(0)
  })

  it('steps down after ~2s of slow frames, one level at a time', () => {
    const q = new QualityGovernor(opts)
    const changes: number[] = []
    for (let i = 0; i < 30 * 12; i++) {
      const c = q.sample(1 / 30)
      if (c !== null) changes.push(c)
    }
    expect(changes).toEqual([1, 2, 3])
  })

  it('ignores the warm-up and short spikes', () => {
    const q = new QualityGovernor(opts)
    for (let i = 0; i < 20; i++) q.sample(0.05) // 1s warm-up of slow frames
    for (let i = 0; i < 20; i++) q.sample(0.05) // 1s slow, not enough
    for (let i = 0; i < 120; i++) q.sample(1 / 60)
    expect(q.level).toBe(0)
  })
})
