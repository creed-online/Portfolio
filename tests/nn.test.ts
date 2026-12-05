import { describe, expect, it } from 'vitest'
import embedded from '../public/data/projects.embedded.json' with { type: 'json' }
import { cosine } from '../src/data/vectors'
import {
  endLine,
  isHit,
  MAX_PROMPT,
  NNGame,
  pickRounds,
  promptSentence,
  roundPoints,
  scoreGuess,
  seededRandom,
  sentences,
  trueNeighbour,
  verdict,
  type NNItem,
} from '../src/games/nn/logic'
import { DIM_ALPHA, GAME_DIM_ALPHA, gameLabelOrder, gameStyles, PICK_DOT_PX, type GameLook } from '../src/figure/styles'

const items = embedded.items as NNItem[]
const item = (id: string, embedding: number[], description = `The ${id} item does a thing well.`, summary = ''): NNItem => ({
  id,
  title: id.toUpperCase(),
  summary,
  description,
  embedding,
})

describe('sentences / promptSentence', () => {
  it('splits at sentence ends followed by a capital or digit', () => {
    expect(sentences('One thing. Two things! 3 more? e.g. not this')).toEqual(['One thing.', 'Two things!', '3 more? e.g. not this'])
    expect(sentences('  spaced\n  out.  Next one.')).toEqual(['spaced out.', 'Next one.'])
  })

  it('takes the first description sentence that fits', () => {
    const d = `${'x'.repeat(150)}. A short second sentence that fits. Third.`
    expect(promptSentence({ description: d, summary: '' })).toBe('A short second sentence that fits.')
  })

  it('falls back to the summary, then to a cut first sentence', () => {
    expect(promptSentence({ description: 'Tiny.', summary: 'The summary is long enough to use.' })).toBe('The summary is long enough to use.')
    const long = `${'word '.repeat(60)}end.`
    const p = promptSentence({ description: long, summary: '' })
    expect(p.length).toBeLessThanOrEqual(MAX_PROMPT)
    expect(p.endsWith('…')).toBe(true)
    expect(p).not.toMatch(/ …$/)
    expect(promptSentence({ description: 'Tiny.', summary: 'Also tiny.' })).toBe('')
  })

  it('gives every real item a prompt of at most 140 chars', () => {
    for (const it of items) {
      const p = promptSentence(it)
      expect(p.length, it.id).toBeGreaterThan(0)
      expect(p.length, it.id).toBeLessThanOrEqual(140)
    }
  })
})

describe('seeded rounds', () => {
  it('is deterministic for a seed', () => {
    const a = pickRounds(items, seededRandom(42)).map((r) => r.sourceId)
    const b = pickRounds(items, seededRandom(42)).map((r) => r.sourceId)
    expect(a).toEqual(b)
    expect(a).toHaveLength(5)
    expect(pickRounds(items, seededRandom(7)).map((r) => r.sourceId)).not.toEqual(a)
  })

  it('never repeats a source in a game, and the answer is never the source', () => {
    for (let seed = 0; seed < 50; seed++) {
      const rounds = pickRounds(items, seededRandom(seed))
      expect(new Set(rounds.map((r) => r.sourceId)).size).toBe(rounds.length)
      for (const r of rounds) {
        expect(r.best.id).not.toBe(r.sourceId)
        expect(r.prompt.length).toBeLessThanOrEqual(140)
      }
    }
  })

  it('returns fewer rounds when there are fewer usable items', () => {
    const few = [item('a', [1, 0]), item('b', [0, 1])]
    expect(pickRounds(few, seededRandom(1))).toHaveLength(2)
  })

  it('seededRandom stays in [0, 1)', () => {
    const r = seededRandom(123)
    for (let i = 0; i < 1000; i++) {
      const x = r()
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })
})

describe('true neighbour and scoring', () => {
  const toy = [item('src', [1, 0, 0]), item('near', [0.9, 0.1, 0]), item('mid', [0.5, 0.5, 0]), item('far', [0, 0, 1])]

  it('finds the other item with the highest cosine', () => {
    const nb = trueNeighbour(toy, 'src')!
    expect(nb.id).toBe('near')
    expect(nb.score).toBeCloseTo(cosine([1, 0, 0], [0.9, 0.1, 0]))
    expect(trueNeighbour(toy, 'nope')).toBeNull()
  })

  it('matches a brute-force argmax on the real data', () => {
    for (const it of items) {
      const best = Math.max(...items.filter((o) => o.id !== it.id).map((o) => cosine(it.embedding, o.embedding)))
      expect(trueNeighbour(items, it.id)!.score, it.id).toBeCloseTo(best, 10)
    }
  })

  it('scores a guess as the cosine against the source; the source and unknown ids are refused', () => {
    expect(scoreGuess(toy, 'src', 'far')).toBeCloseTo(0)
    expect(scoreGuess(toy, 'src', 'mid')).toBeCloseTo(Math.SQRT1_2)
    expect(scoreGuess(toy, 'src', 'src')).toBeNull()
    expect(scoreGuess(toy, 'src', 'ghost')).toBeNull()
  })

  it('round points are pick ÷ best, clamped', () => {
    expect(roundPoints(0.44, 0.88)).toBeCloseTo(0.5)
    expect(roundPoints(0.88, 0.88)).toBe(1)
    expect(roundPoints(-0.1, 0.5)).toBe(0)
    expect(roundPoints(0, 0)).toBe(1)
  })
})

describe('verdicts and end lines', () => {
  it('uses the pick ÷ best thresholds', () => {
    expect(verdict(0.88, 0.88)).toBe('spot on')
    expect(verdict(0.98, 1)).toBe('spot on')
    expect(verdict(0.979, 1)).toBe('close')
    expect(verdict(0.9, 1)).toBe('close')
    expect(verdict(0.899, 1)).toBe('warm')
    expect(verdict(0.75, 1)).toBe('warm')
    expect(verdict(0.749, 1)).toBe('far')
    expect(verdict(-0.2, 0.4)).toBe('far')
    expect(isHit('spot on') && isHit('close')).toBe(true)
    expect(isHit('warm') || isHit('far')).toBe(false)
  })

  it('picks the one-liner by total out of 5', () => {
    expect(endLine(5)).toBe("you'd make a decent retriever.")
    expect(endLine(4.5)).toBe("you'd make a decent retriever.")
    expect(endLine(4.49)).toBe('a solid embedding model.')
    expect(endLine(3.5)).toBe('a solid embedding model.')
    expect(endLine(3.49)).toBe('more noise than signal. again?')
    expect(endLine(0)).toBe('more noise than signal. again?')
  })
})

describe('NNGame', () => {
  it('plays five rounds: prompt → reveal → … → end', () => {
    const g = new NNGame(items, 99)
    expect(g.rounds).toHaveLength(5)
    expect(g.phase).toBe('prompt')
    expect(g.meanCos).toBeNull()
    for (let k = 0; k < 5; k++) {
      const r = g.round!
      expect(g.guess(r.sourceId)).toBeNull() // the source can't be picked
      const res = g.guess(r.best.id)!
      expect(res.verdict).toBe('spot on')
      expect(res.points).toBe(1)
      expect(g.phase).toBe('reveal')
      expect(g.guess(r.best.id)).toBeNull() // one guess per round
      g.next()
    }
    expect(g.phase).toBe('end')
    expect(g.total).toBeCloseTo(5)
    expect(endLine(g.total)).toBe("you'd make a decent retriever.")
  })

  it('totals pick ÷ best and keeps a mean raw cosine', () => {
    const g = new NNGame(items, 3)
    const r = g.round!
    const worst = items.filter((it) => it.id !== r.sourceId).sort((a, b) => scoreGuess(items, r.sourceId, a.id)! - scoreGuess(items, r.sourceId, b.id)!)[0]
    const res = g.guess(worst.id)!
    expect(res.verdict).toBe('far')
    expect(g.total).toBeCloseTo(roundPoints(res.score, r.best.score))
    expect(g.meanCos).toBeCloseTo(res.score)
  })
})

describe('figure styles during the game', () => {
  const its = [
    { id: 'a', kind: 'project' as const },
    { id: 'b', kind: 'skill' as const },
    { id: 'c', kind: 'tool' as const },
    { id: 'd', kind: 'project' as const },
  ]

  it('prompt: everything at 55%, the source hidden, nothing hot', () => {
    const s = gameStyles(its, { phase: 'prompt', hidden: 'b', pick: null, best: null }, 0)
    expect([...s.alpha]).toEqual([GAME_DIM_ALPHA, 0, GAME_DIM_ALPHA, GAME_DIM_ALPHA].map(Math.fround))
    expect([...s.hot]).toEqual([0, 0, 0, 0])
    expect(s.fill[0]).toBe(1) // no infrared hover fill while playing
  })

  it('reveal: the neighbour is the single hot dot, the pick a paper ring, the rest dimmed', () => {
    const look: GameLook = { phase: 'reveal', hidden: 'b', pick: 'a', best: 'c' }
    const s = gameStyles(its, look, -1)
    expect([...s.hot]).toEqual([0, 0, 1, 0])
    expect(s.fill[0]).toBe(0)
    expect(s.size[0]).toBe(PICK_DOT_PX)
    expect([...s.alpha]).toEqual([1, 0, 1, Math.fround(DIM_ALPHA)])
    expect(gameLabelOrder(its, look, -1).slice(0, 2)).toEqual([2, 0])
  })

  it('a pick on the neighbour is just the hot dot', () => {
    const s = gameStyles(its, { phase: 'reveal', hidden: 'b', pick: 'd', best: 'd' }, -1)
    expect([...s.hot]).toEqual([0, 0, 0, 1])
    expect(s.fill[3]).toBe(1)
  })
})

// ---------- reveal connector, label placement, nudge, start button ----------
import { allocSegment, connector, CONNECTOR_GAP_PX, nearestCorner, segmentHitsRect } from '../src/figure/connector'
import { allocLabels, layoutLabels, type LabelLayout } from '../src/figure/labels'
import { markNudgeSeen, NUDGE_AFTER_MS, NUDGE_KEY, nudgeSeen, shouldNudge } from '../src/figure/nudge'
import { mostlyInView } from '../src/latent/launch'
import { projectToScreen } from '../src/latent/pick'

describe('reveal connector geometry', () => {
  it('runs from dot edge to dot edge along the pick → neighbour direction', () => {
    const s = connector({ x: 100, y: 100 }, { x: 400, y: 500 }, 8, 15)!
    // Direction (0.6, 0.8); trimmed by radius + gap at each end.
    const ta = 8 + CONNECTOR_GAP_PX
    const tb = 15 + CONNECTOR_GAP_PX
    expect(s.x1).toBeCloseTo(100 + 0.6 * ta)
    expect(s.y1).toBeCloseTo(100 + 0.8 * ta)
    expect(s.x2).toBeCloseTo(400 - 0.6 * tb)
    expect(s.y2).toBeCloseTo(500 - 0.8 * tb)
  })

  it('scales device-pixel points to the same CSS px at any devicePixelRatio', () => {
    const css = { a: { x: 212.4, y: 96.8 }, b: { x: 640.2, y: 355.4 } }
    const ref = connector(css.a, css.b, 8, 15)!
    for (const dpr of [1, 1.25, 1.5, 2, 2.75]) {
      const dev = (p: { x: number; y: number }) => ({ x: p.x * dpr, y: p.y * dpr })
      const s = connector(dev(css.a), dev(css.b), 8, 15, 1 / dpr)!
      for (const k of ['x1', 'y1', 'x2', 'y2'] as const) expect(s[k]).toBeCloseTo(ref[k], 6)
    }
  })

  it('takes the projection in CSS px, so the line meets the dots whatever the renderer pixel ratio', () => {
    // The GL view projects with its CSS size (renderer.setPixelRatio only changes the backing
    // store), so the endpoints must not move with DPR. Identity view-projection: NDC → CSS px.
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    const a = projectToScreen([-0.5, 0.5, 0], I, 1310, 560)
    const b = projectToScreen([0.25, -0.25, 0], I, 1310, 560)
    expect([a.x, a.y]).toEqual([327.5, 140])
    expect([b.x, b.y]).toEqual([818.75, 350])
    const s = connector(a, b, 0, 0)!
    expect(s.x1).toBeCloseTo(a.x + ((b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y)) * CONNECTOR_GAP_PX)
  })

  it('follows the dots: recomputing into the same segment tracks new positions', () => {
    const out = allocSegment()
    connector({ x: 0, y: 0 }, { x: 100, y: 0 }, 0, 0, 1, out)
    const moved = connector({ x: 10, y: 50 }, { x: 110, y: 50 }, 0, 0, 1, out)
    expect(moved).toBe(out)
    expect([out.x1, out.y1, out.x2, out.y2]).toEqual([13, 50, 107, 50])
  })

  it('draws nothing for off-screen dots or dots that touch', () => {
    expect(connector({ x: NaN, y: 0 }, { x: 100, y: 0 }, 5, 5)).toBeNull()
    expect(connector({ x: 0, y: 0 }, { x: Infinity, y: 0 }, 5, 5)).toBeNull()
    expect(connector({ x: 0, y: 0 }, { x: 20, y: 0 }, 8, 8)).toBeNull()
  })

  it('aims the hover preview at the nearest corner of the round card', () => {
    const card = { x: 18, y: 18, w: 320, h: 180 }
    expect(nearestCorner(card, { x: 600, y: 300 })).toEqual({ x: 338, y: 198 })
    expect(nearestCorner(card, { x: 100, y: 400 })).toEqual({ x: 18, y: 198 })
  })

  it('knows when a segment crosses a box', () => {
    const s = { x1: 0, y1: 0, x2: 100, y2: 100 }
    expect(segmentHitsRect(s, 40, 40, 20, 20)).toBe(true)
    expect(segmentHitsRect(s, 60, 0, 30, 20)).toBe(false)
    expect(segmentHitsRect(s, 60, 0, 30, 20, 50)).toBe(true)
    expect(segmentHitsRect({ x1: 10, y1: 10, x2: 12, y2: 12 }, 0, 0, 50, 50)).toBe(true) // inside
    expect(segmentHitsRect({ x1: 0, y1: 5, x2: 100, y2: 5 }, 20, 10, 10, 10)).toBe(false) // parallel, outside
  })
})

describe('reveal label placement', () => {
  function labels(n: number): LabelLayout {
    const L = allocLabels(n)
    for (let i = 0; i < n; i++) {
      L.w[i] = 120
      L.h[i] = 22
      L.r[i] = 5
    }
    return L
  }
  const box = (L: LabelLayout, i: number) => ({ x: L.left[i], y: L.top[i], w: L.w[i], h: L.h[i] })
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

  it('keeps ordinary labels off the pick → neighbour line', () => {
    const L = labels(3)
    L.x[0] = 100 // pick
    L.y[0] = 200
    L.x[1] = 400 // neighbour
    L.y[1] = 200
    L.x[2] = 200 // a bystander whose right-hand label would sit on the line
    L.y[2] = 195
    const line = connector({ x: 100, y: 200 }, { x: 400, y: 200 }, 5, 5)!
    layoutLabels(L, [2], 800, 400, null, line)
    expect(L.visible[2]).toBe(0)
    L.y[2] = 150
    layoutLabels(L, [2], 800, 400, null, line)
    expect(L.visible[2]).toBe(1)
  })

  it('places the forced pick label and the neighbour tag clear of each other, the line and their own dots', () => {
    // 390px-wide plot: the neighbour just right of centre, the pick a little below-left.
    const L = labels(2)
    L.w[0] = 150 // neighbour tag (ink box)
    L.h[0] = 28
    L.r[0] = 15
    L.w[1] = 190 // "your pick: …"
    L.r[1] = 12
    L.x[0] = 210
    L.y[0] = 220
    L.x[1] = 170
    L.y[1] = 250
    L.forced[0] = 1
    L.forced[1] = 1
    const line = connector({ x: 170, y: 250 }, { x: 210, y: 220 }, 8, 15)
    layoutLabels(L, [0, 1], 370, 420, null, line)
    expect([L.visible[0], L.visible[1]]).toEqual([1, 1])
    expect(overlap(box(L, 0), box(L, 1))).toBe(false)
    for (const i of [0, 1]) {
      // Never over either dot.
      for (const j of [0, 1]) expect(overlap(box(L, i), { x: L.x[j] - L.r[j], y: L.y[j] - L.r[j], w: 2 * L.r[j], h: 2 * L.r[j] })).toBe(false)
      if (line) expect(segmentHitsRect(line, L.left[i], L.top[i], L.w[i], L.h[i])).toBe(false)
    }
  })

  it('reserves the round card and the reveal block: forced labels go above or below instead', () => {
    const L = labels(1)
    L.forced[0] = 1
    L.x[0] = 200
    L.y[0] = 300
    // Both sides blocked by the reveal score (left) and button (right); above is free.
    const reserved = [
      { x: 0, y: 294, w: 190, h: 120 },
      { x: 212, y: 294, w: 178, h: 120 },
    ]
    layoutLabels(L, [0], 390, 420, reserved)
    expect(L.visible[0]).toBe(1)
    expect(L.side[0]).toBe(2)
    for (const r of reserved) expect(overlap(box(L, 0), r)).toBe(false)
    expect(L.top[0] + L.h[0]).toBeLessThanOrEqual(300 - 5)
  })

  it('accepts a single reserved rect as before', () => {
    const L = labels(1)
    L.x[0] = 30
    L.y[0] = 30
    layoutLabels(L, [0], 800, 400, { x: 0, y: 0, w: 300, h: 60 })
    expect(L.visible[0]).toBe(0)
  })
})

describe('play nudge', () => {
  const base = { seen: false, playing: false, hovered: false, visibleMs: 0 }
  it('shows after hovering a dot and leaving the figure', () => {
    expect(shouldNudge(base, 'leave')).toBe(false)
    expect(shouldNudge({ ...base, hovered: true }, 'leave')).toBe(true)
  })
  it('shows after about 20s on screen', () => {
    expect(shouldNudge({ ...base, visibleMs: NUDGE_AFTER_MS - 1000 }, 'tick')).toBe(false)
    expect(shouldNudge({ ...base, visibleMs: NUDGE_AFTER_MS }, 'tick')).toBe(true)
  })
  it('never shows twice, or while playing', () => {
    expect(shouldNudge({ ...base, hovered: true, seen: true }, 'leave')).toBe(false)
    expect(shouldNudge({ ...base, visibleMs: 1e6, playing: true }, 'tick')).toBe(false)
  })
  it('remembers itself in sessionStorage, and survives storage that throws', () => {
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
    expect(nudgeSeen(store)).toBe(false)
    markNudgeSeen(store)
    expect(m.get(NUDGE_KEY)).toBe('1')
    expect(nudgeSeen(store)).toBe(true)
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(nudgeSeen(broken)).toBe(false)
    expect(() => markNudgeSeen(broken)).not.toThrow()
    expect(nudgeSeen(null)).toBe(false)
  })
})

describe('header play button', () => {
  it('scrolls only when Fig. 1 is not mostly on screen', () => {
    expect(mostlyInView(100, 660, 864)).toBe(true)
    expect(mostlyInView(500, 1060, 864)).toBe(false)
    expect(mostlyInView(-2000, -1440, 864)).toBe(false)
    // Taller than the viewport: filling it counts.
    expect(mostlyInView(-50, 1200, 864)).toBe(true)
    expect(mostlyInView(0, 0, 864)).toBe(false)
  })
})
