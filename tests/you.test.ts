import { describe, expect, it, vi } from 'vitest'
import {
  canEmbed,
  computeYou,
  dispatchVisit,
  embedDetail,
  embedOnEnter,
  EVENT_EMBED,
  EVENT_FOCUS,
  focusDetail,
  keywordResult,
  raceTimeout,
  TIMED_OUT,
  keywordScores,
  loadingText,
  LOADING_TEXT,
  rankScores,
  topK,
  weightedPosition,
  youCaption,
  youStatus,
  type YouItem,
} from '../src/figure/you'

const unit = (...v: number[]) => {
  const n = Math.hypot(...v)
  return v.map((x) => x / n)
}

const items: YouItem[] = [
  { id: 'argoes', title: 'ARGOES', summary: 'A voice agent for restaurants', tags: ['Python', 'voice'], embedding: unit(1, 0, 0), position: [1, 0, 0] },
  { id: 'rag', title: 'RAG', summary: 'Retrieval augmented generation over documents', tags: ['retrieval', 'embeddings'], embedding: unit(0, 1, 0), position: [0, 1, 0] },
  { id: 'docker', title: 'Docker', summary: 'Containers for deploys', tags: ['devops'], embedding: unit(0, 0, 1), position: [0, 0, 1] },
  { id: 'azure', title: 'Azure', summary: 'Cloud VM hosting', tags: ['cloud'], embedding: unit(1, 1, 1), position: [-1, -1, -1] },
]

describe('topK', () => {
  it('orders by cosine, best first, limited to k', () => {
    const r = topK(unit(1, 0.1, 0), items, 3)
    expect(r.map((x) => items[x.index].id)).toEqual(['argoes', 'azure', 'rag'])
    expect(r[0].score).toBeGreaterThan(r[1].score)
  })
  it('keeps input order on ties and handles k bigger than the list', () => {
    expect(rankScores([0.5, 0.5, 0.1], 5).map((r) => r.index)).toEqual([0, 1, 2])
    expect(rankScores([1, 2], 0)).toEqual([])
  })
  it('accepts typed arrays', () => {
    expect(topK(new Float32Array([0, 0, 1]), items, 1)[0].index).toBe(2)
  })
})

describe('weightedPosition', () => {
  it('lands on the item when one score dominates', () => {
    const p = weightedPosition([{ score: 0.9, position: [1, 0, 0] }, { score: 0.01, position: [0, 1, 0] }])
    expect(p[0]).toBeGreaterThan(0.99)
    expect(p[1]).toBeLessThan(0.01)
  })
  it('is the midpoint for equal scores and a plain mean when all are non-positive', () => {
    expect(weightedPosition([{ score: 0.5, position: [0, 0, 0] }, { score: 0.5, position: [2, 4, 6] }])).toEqual([1, 2, 3])
    expect(weightedPosition([{ score: -1, position: [0, 0, 0] }, { score: 0, position: [2, 2, 2] }])).toEqual([1, 1, 1])
  })
  it('is the origin for no neighbours and always inside the neighbours bounding box', () => {
    expect(weightedPosition([])).toEqual([0, 0, 0])
    const p = weightedPosition([{ score: 0.7, position: [1, 1, 1] }, { score: 0.6, position: [-1, 0, 0.5] }, { score: 0.2, position: [0, -1, 0] }])
    expect(p[0]).toBeGreaterThanOrEqual(-1)
    expect(p[0]).toBeLessThanOrEqual(1)
    expect(p[1]).toBeGreaterThanOrEqual(-1)
  })
})

describe('keyword fallback', () => {
  it('weights title over tags over summary and normalises to 0..1', () => {
    const s = keywordScores('docker', items)
    expect(s[2]).toBe(1)
    expect(s[0]).toBe(0)
    const tag = keywordScores('retrieval', items)[1]
    const text = keywordScores('restaurants', items)[0]
    expect(tag).toBeCloseTo(2 / 3)
    expect(text).toBeCloseTo(1 / 3)
    for (const x of [...s, tag, text]) expect(x).toBeLessThanOrEqual(1)
  })
  it('ignores stop words and returns zeros for an empty query', () => {
    expect(keywordScores('the and of', items).every((x) => x === 0)).toBe(true)
    expect(keywordScores('', items).every((x) => x === 0)).toBe(true)
    expect(keywordScores('I need a voice agent', items)[0]).toBeGreaterThan(0)
  })
  it('flags results as approximate and is null with no overlap', () => {
    const r = keywordResult('voice agent for restaurants', items)
    expect(r?.approximate).toBe(true)
    expect(r?.nearest[0].id).toBe('argoes')
    expect(keywordResult('zzz qqq', items)).toBeNull()
  })
})

describe('computeYou', () => {
  it('uses the injected embedder and cosine', async () => {
    const calls: string[] = []
    const r = await computeYou('  find me docs  ', items, async (t) => {
      calls.push(t)
      return unit(0.1, 1, 0)
    })
    expect(calls).toEqual(['find me docs'])
    expect(r?.approximate).toBe(false)
    expect(r?.nearest[0].id).toBe('rag')
    expect(r?.nearest).toHaveLength(3)
    expect(r?.indices[0]).toBe(1)
    expect(r?.query).toBe('find me docs')
  })
  it('falls back to keywords when the embedder throws, is missing or returns garbage', async () => {
    const q = 'a voice agent'
    for (const e of [
      async () => {
        throw new Error('offline')
      },
      null,
      async () => [1, 2],
      async () => [NaN, 0, 0],
    ]) {
      const r = await computeYou(q, items, e)
      expect(r?.approximate).toBe(true)
      expect(r?.nearest[0].id).toBe('argoes')
    }
  })
  it('returns null for empty text, or when nothing matches and there is no model', async () => {
    expect(await computeYou('   ', items, async () => unit(1, 0, 0))).toBeNull()
    expect(await computeYou('zzz', items, null)).toBeNull()
  })
})

describe('Enter and affordance rules', () => {
  it('embeds sentences and unmatched text, but lets short matching searches focus', () => {
    expect(embedOnEnter('agents', 2)).toBe(false)
    expect(embedOnEnter('agents', 0)).toBe(true)
    expect(embedOnEnter('i build voice agents', 3)).toBe(true)
    expect(embedOnEnter('hi', 0)).toBe(false)
    expect(embedOnEnter('retrieval agents', 4)).toBe(false)
  })
  it('offers embed for any real text', () => {
    expect(canEmbed('  ab ')).toBe(false)
    expect(canEmbed('abc')).toBe(true)
  })
})

describe('caption, status, loading text', () => {
  const r = { nearest: [{ id: 'argoes', title: 'Argoes', score: 0.714 }, { id: 'rag', title: 'RAG', score: 0.6 }], approximate: false }
  it('formats the Fig. 1b caption', () => {
    const c = youCaption(r)
    expect(c.label).toBe('Fig. 1b.')
    expect(c.text).toContain('You, embedded. Nearest: ARGOES (0.71) · RAG (0.60).')
    expect(c.text).not.toContain('Approximate')
  })
  it('says approximate for the fallback', () => {
    expect(youCaption({ ...r, approximate: true }).text).toContain('Approximate')
    expect(youStatus({ ...r, approximate: true })).toContain('approximate')
    expect(youStatus(r)).toContain('Argoes 0.71')
  })
  it('loading line is honest and takes a percentage', () => {
    expect(loadingText(null)).toBe(LOADING_TEXT)
    expect(LOADING_TEXT).toBe('loading model · ~23 MB + runtime · once')
    expect(loadingText(41.6)).toBe('loading model · ~23 MB + runtime · once · 42%')
    expect(loadingText(250)).toContain('100%')
  })
})

describe('visit events', () => {
  it('builds detail shapes as copies', () => {
    const res = { query: 'q', nearest: [{ id: 'a', title: 'A', score: 0.5 }], position: [1, 2, 3] as [number, number, number] }
    const d = embedDetail(res)
    expect(d).toEqual({ query: 'q', nearest: [{ id: 'a', title: 'A', score: 0.5 }], position: [1, 2, 3] })
    d.position[0] = 99
    d.nearest[0].id = 'x'
    expect(res.position[0]).toBe(1)
    expect(res.nearest[0].id).toBe('a')
    expect(focusDetail('rag')).toEqual({ id: 'rag' })
  })
  it('dispatches CustomEvents with the detail', () => {
    const t = new EventTarget()
    const got: [string, unknown][] = []
    for (const type of [EVENT_EMBED, EVENT_FOCUS]) t.addEventListener(type, (e) => got.push([e.type, (e as CustomEvent).detail]))
    dispatchVisit(t, EVENT_FOCUS, focusDetail('azure'))
    dispatchVisit(t, EVENT_EMBED, { query: 'x' })
    expect(got).toEqual([[EVENT_FOCUS, { id: 'azure' }], [EVENT_EMBED, { query: 'x' }]])
    expect(EVENT_EMBED).toBe('visit:embed')
    expect(EVENT_FOCUS).toBe('visit:focus')
  })
})

describe('raceTimeout', () => {
  it('times out on a load that never resolves, then the keyword fallback still answers', async () => {
    vi.useFakeTimers()
    try {
      const never = new Promise<never>(() => {})
      const raced = raceTimeout(never, 18_000)
      vi.advanceTimersByTime(18_000)
      expect(await raced).toBe(TIMED_OUT)
      expect((await computeYou('a voice agent', items, null))?.approximate).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
  it('passes through a value or error that arrives in time', async () => {
    expect(await raceTimeout(Promise.resolve(5), 1000)).toBe(5)
    await expect(raceTimeout(Promise.reject(new Error('x')), 1000)).rejects.toThrow('x')
  })
})
