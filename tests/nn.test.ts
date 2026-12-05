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
