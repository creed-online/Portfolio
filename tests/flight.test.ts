import { describe, expect, it } from 'vitest'
import {
  allocPose,
  buildPath,
  canFly,
  DWELL_S,
  easeInOut,
  flightPose,
  legDone,
  oneLine,
  pathStops,
  shouldAdvance,
  stepIndex,
  stopCaption,
  stopStatus,
  type StopItem,
} from '../src/figure/flight'

const unit = (...v: number[]) => {
  const n = Math.hypot(...v)
  return v.map((x) => x / n)
}
const mk = (id: string, kind: string, v: number[]): StopItem => ({ id, kind, title: id.toUpperCase(), summary: `${id} does things. More text.`, embedding: unit(...v) })

const items: StopItem[] = [
  mk('p1', 'project', [1, 0, 0]),
  mk('s1', 'skill', [0.9, 0.3, 0]),
  mk('p2', 'project', [0.5, 0.8, 0]),
  mk('t1', 'tool', [0.4, 0.9, 0.1]),
  mk('p3', 'project', [0, 1, 0.3]),
  mk('s2', 'skill', [0, 0.2, 1]),
  mk('p4', 'project', [0.1, 0.1, 1]),
]

describe('buildPath', () => {
  it('alternates project and skill/tool by nearest, with no repeats', () => {
    const p = buildPath(items, 0, 5)
    expect(p).toHaveLength(5)
    expect(new Set(p).size).toBe(5)
    expect(p[0]).toBe(0)
    expect(items[p[1]].kind).not.toBe('project')
    expect(items[p[2]].kind).toBe('project')
    expect(items[p[3]].kind).not.toBe('project')
    expect(items[p[4]].kind).toBe('project')
    expect(p[1]).toBe(1) // s1 is the nearest non-project to p1
  })
  it('starts from a skill by going to a project next', () => {
    const p = buildPath(items, 1, 3)
    expect(items[p[1]].kind).toBe('project')
  })
  it('falls back to any kind when one runs out, and stops at the item count', () => {
    const few = [mk('a', 'project', [1, 0]), mk('b', 'project', [0.9, 0.1]), mk('c', 'project', [0, 1])]
    expect(buildPath(few, 0, 5)).toEqual([0, 1, 2])
    expect(buildPath(items, 0, 99)).toHaveLength(items.length)
    expect(new Set(buildPath(items, 0, 99)).size).toBe(items.length)
  })
  it('is empty for a bad start or zero stops, and deterministic', () => {
    expect(buildPath(items, -1)).toEqual([])
    expect(buildPath(items, 99)).toEqual([])
    expect(buildPath(items, 0, 0)).toEqual([])
    expect(buildPath(items, 2, 4)).toEqual(buildPath(items, 2, 4))
  })
})

describe('stops and captions', () => {
  const stops = pathStops(items, buildPath(items, 0, 3))
  it('computes similarity to the previous stop', () => {
    expect(stops[0].similarity).toBeNull()
    expect(stops[1].similarity).toBeGreaterThan(0.8)
    expect(stops[1].similarity).toBeLessThanOrEqual(1)
  })
  it('writes the caption card text', () => {
    const c = stopCaption(stops[1], 1, 3)
    expect(c.kicker).toBe('Stop 2 of 3 · skill')
    expect(c.title).toBe('S1')
    expect(c.summary).toBe('s1 does things.')
    expect(c.similarity).toMatch(/^0\.\d\d similar to the previous stop$/)
    expect(stopCaption(stops[0], 0, 3).similarity).toBe('start of the path')
    expect(stopStatus(c)).toContain('Stop 2 of 3')
  })
  it('cuts long summaries to one line', () => {
    expect(oneLine('First sentence. Second one.')).toBe('First sentence.')
    const long = 'word '.repeat(60)
    const s = oneLine(long, 40)
    expect(s.length).toBeLessThanOrEqual(40)
    expect(s.endsWith('…')).toBe(true)
  })
})

describe('stepping and flight interpolation', () => {
  it('clamps at both ends', () => {
    expect(stepIndex(0, -1, 5)).toBe(0)
    expect(stepIndex(4, 1, 5)).toBe(4)
    expect(stepIndex(2, 1, 5)).toBe(3)
    expect(stepIndex(0, 1, 0)).toBe(0)
  })
  it('eases with fixed ends and a monotone middle', () => {
    expect(easeInOut(0)).toBe(0)
    expect(easeInOut(1)).toBe(1)
    expect(easeInOut(-3)).toBe(0)
    expect(easeInOut(9)).toBe(1)
    expect(easeInOut(0.5)).toBeCloseTo(0.5)
    expect(easeInOut(0.25)).toBeLessThan(0.25)
    expect(easeInOut(0.75)).toBeGreaterThan(0.75)
  })
  it('interpolates every pose field and ends exactly on the target', () => {
    const a = { fx: 0, fy: 0, fz: 0, amount: 0, yaw: 0, pitch: 0 }
    const b = { fx: 2, fy: -4, fz: 6, amount: 1, yaw: 1, pitch: -0.5 }
    const out = allocPose()
    flightPose(a, b, 0.6, 1.2, out)
    expect(out.fx).toBeCloseTo(1)
    expect(out.fy).toBeCloseTo(-2)
    expect(out.amount).toBeCloseTo(0.5)
    flightPose(a, b, 1.2, 1.2, out)
    expect(out).toEqual(b)
    flightPose(a, b, 0, 1.2, out)
    expect(out).toEqual(a)
  })
  it('cuts when the duration is zero (reduced motion)', () => {
    const out = allocPose()
    const b = { fx: 1, fy: 1, fz: 1, amount: 1, yaw: 2, pitch: 1 }
    flightPose(allocPose(), b, 0, 0, out)
    expect(out).toEqual(b)
    expect(legDone(0, 0)).toBe(true)
    expect(legDone(0.5, 1.2)).toBe(false)
    expect(legDone(1.2, 1.2)).toBe(true)
  })
})

describe('controls', () => {
  it('auto-advances after the dwell, never past the last stop or when off', () => {
    expect(shouldAdvance(true, DWELL_S, 0, 5)).toBe(true)
    expect(shouldAdvance(true, DWELL_S - 0.1, 0, 5)).toBe(false)
    expect(shouldAdvance(true, 99, 4, 5)).toBe(false)
    expect(shouldAdvance(false, 99, 0, 5)).toBe(false)
  })
  it('is disabled during the game and on the SVG fallback', () => {
    expect(canFly(true, false)).toBe(true)
    expect(canFly(true, true)).toBe(false)
    expect(canFly(false, false)).toBe(false)
  })
})
