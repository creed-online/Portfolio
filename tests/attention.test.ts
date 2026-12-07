import { describe, expect, it } from 'vitest'
import {
  MIN_SCORE, arcPath, attnReduce, clampToEdge, initialAttnState, separateLabels, strongMatches, type AttnEvent, describeRelated, formatScore, rowEnd, scoreStyle, scoreT, startPoint, validateAttention,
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

describe('minimum score', () => {
  it('drops weak matches but keeps the boundary', () => {
    expect(MIN_SCORE).toBe(0.2)
    const top = [{ id: 'a', score: 0.424 }, { id: 'b', score: 0.2 }, { id: 'c', score: 0.133 }]
    expect(strongMatches(top).map((t) => t.id)).toEqual(['a', 'b'])
  })
})

describe('label stacking', () => {
  it('leaves separated labels alone', () => {
    expect(separateLabels([{ x: 10, y: 20, dir: 1 }, { x: 10, y: 80, dir: 1 }])).toEqual([20, 80])
  })
  it('stacks colliding labels downward from the top edge', () => {
    const ys = separateLabels([{ x: 12, y: 42, dir: 1 }, { x: 12, y: 42, dir: 1 }, { x: 12, y: 42, dir: 1 }])
    expect(ys).toEqual([42, 56, 70])
  })
  it('stacks upward from the bottom edge', () => {
    const ys = separateLabels([{ x: 300, y: 700, dir: -1 }, { x: 300, y: 700, dir: -1 }])
    expect(ys).toEqual([700, 686])
  })
  it('ignores labels far apart horizontally', () => {
    expect(separateLabels([{ x: 12, y: 42, dir: 1 }, { x: 400, y: 42, dir: 1 }])).toEqual([42, 42])
  })
})

describe('interaction reducer', () => {
  const run = (...evs: AttnEvent[]) => evs.reduce(attnReduce, initialAttnState)
  it('mouse hover activates and leaving clears, unless focused', () => {
    expect(run({ type: 'enter', id: 'a', touch: false }).active).toBe('a')
    expect(run({ type: 'enter', id: 'a', touch: false }, { type: 'leave', id: 'a', touch: false, focused: false }).active).toBeNull()
    expect(run({ type: 'enter', id: 'a', touch: false }, { type: 'leave', id: 'a', touch: false, focused: true }).active).toBe('a')
  })
  it('touch pointerenter/leave do nothing', () => {
    expect(run({ type: 'enter', id: 'a', touch: true }).active).toBeNull()
  })
  it('keyboard focus activates, blur clears', () => {
    expect(run({ type: 'focus', id: 'a' }).active).toBe('a')
    expect(run({ type: 'focus', id: 'a' }, { type: 'blur', id: 'a' }).active).toBeNull()
  })
  it('a touch tap toggles on click, ignoring the focus it causes', () => {
    const down = { type: 'down', id: 'a', touch: true } as const
    const s1 = run(down, { type: 'focus', id: 'a' }, { type: 'click', id: 'a' })
    expect(s1).toEqual({ active: 'a', touchTap: false })
    const s2 = [down, { type: 'focus', id: 'a' } as const, { type: 'click', id: 'a' } as const].reduce(attnReduce, s1)
    expect(s2.active).toBeNull()
  })
  it('tapping another phrase switches to it', () => {
    const s = run({ type: 'down', id: 'a', touch: true }, { type: 'click', id: 'a' }, { type: 'down', id: 'b', touch: true }, { type: 'click', id: 'b' })
    expect(s.active).toBe('b')
  })
  it('pointercancel (touch became a scroll) resets touchTap so keyboard focus works again', () => {
    const s = run({ type: 'down', id: 'a', touch: true }, { type: 'cancel' })
    expect(s.touchTap).toBe(false)
    expect(attnReduce(s, { type: 'focus', id: 'a' }).active).toBe('a')
  })
  it('without a cancel, a stale touchTap would swallow focus; a key press clears it', () => {
    const stale = run({ type: 'down', id: 'a', touch: true })
    expect(attnReduce(stale, { type: 'focus', id: 'a' }).active).toBeNull()
    expect(attnReduce(attnReduce(stale, { type: 'key' }), { type: 'focus', id: 'a' }).active).toBe('a')
  })
  it('a mouse pointerdown clears touchTap', () => {
    expect(run({ type: 'down', id: 'a', touch: true }, { type: 'down', id: 'a', touch: false }).touchTap).toBe(false)
  })
  it('click without a touch pointerdown is ignored', () => {
    expect(run({ type: 'click', id: 'a' }).active).toBeNull()
  })
  it('Escape clears active and touchTap', () => {
    const s = run({ type: 'enter', id: 'a', touch: false }, { type: 'down', id: 'a', touch: true }, { type: 'escape' })
    expect(s).toEqual({ active: null, touchTap: false })
  })
  it('a touch outside clears; a mouse press outside does not', () => {
    const on = run({ type: 'enter', id: 'a', touch: false })
    expect(attnReduce(on, { type: 'outsideDown', touch: true }).active).toBeNull()
    expect(attnReduce(on, { type: 'outsideDown', touch: false }).active).toBe('a')
  })
})
