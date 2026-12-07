import { describe, expect, it } from 'vitest'
import { findContactDetails } from '../src/upwork'
import { formatDate, formatDuration, initialState, issueNumber, parseEmbed, reduce, rowOpensProject, secondsOnPage, type VisitEvent } from '../src/visit/journal'
import { pdfFromJpeg, readJpegSize } from '../src/visit/pdf'
import {
  POSTER_H,
  POSTER_W,
  buildPosterModel,
  drawPoster,
  fitSize,
  halftoneDots,
  normalisePoints,
  rng,
  wrapLines,
  type Ctx,
  type MapItem,
} from '../src/visit/poster'

const run = (events: VisitEvent[], t0 = 1000) => events.reduce(reduce, initialState(t0))

const items: MapItem[] = [
  { id: 'a', title: 'Alpha', kind: 'project', position: [0, 0, 0] },
  { id: 'b', title: 'Beta', kind: 'project', position: [1, 1, 0] },
  { id: 'c', title: 'Gamma', kind: 'skill', position: [0.5, 0.2, 0] },
]

/** A context that records every call and property write. */
function fakeCtx() {
  const calls: { op: string; args: unknown[] }[] = []
  const texts: string[] = []
  const state: Record<string, unknown> = {}
  const ctx = new Proxy(state, {
    get(_t, prop: string) {
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 10 })
      if (prop in state) return state[prop]
      return (...args: unknown[]) => {
        calls.push({ op: prop, args })
        if (prop === 'fillText') texts.push(String(args[0]))
      }
    },
    set(_t, prop: string, v) {
      state[prop] = v
      return true
    },
  }) as unknown as Ctx
  return { ctx, calls, texts }
}

describe('journal reducer', () => {
  it('records sections once, in order', () => {
    const s = run([{ type: 'section', id: 'hero' }, { type: 'section', id: 'work' }, { type: 'section', id: 'hero' }])
    expect(s.sections).toEqual(['hero', 'work'])
  })

  it('records opened projects without repeats and adds them to the path', () => {
    const s = run([{ type: 'open', id: 'a' }, { type: 'open', id: 'b' }, { type: 'open', id: 'a' }])
    expect(s.opened).toEqual(['a', 'b'])
    expect(s.path.map((p) => p.kind)).toEqual(['open', 'open', 'open'])
  })

  it('handles visit:focus and visit:embed, ignoring bad details', () => {
    const s = run([
      { type: 'focus', id: 'a' },
      { type: 'focus', id: 'a' },
      { type: 'embed', detail: { query: ' rag demos ', nearest: [{ id: 'a', title: 'Alpha', score: 0.8 }, { nope: 1 }], position: [0.1, 0.2, 0.3] } },
      { type: 'embed', detail: { query: 5 } },
      { type: 'embed', detail: null },
    ])
    expect(s.embeds).toHaveLength(1)
    expect(s.embeds[0]).toEqual({ query: 'rag demos', nearest: [{ id: 'a', title: 'Alpha', score: 0.8 }], position: [0.1, 0.2, 0.3] })
    expect(s.path).toEqual([
      { kind: 'focus', id: 'a' },
      { kind: 'query', position: [0.1, 0.2, 0.3] },
    ])
  })

  it('parseEmbed tolerates a missing position or nearest list', () => {
    expect(parseEmbed({ query: 'x' })).toEqual({ query: 'x', nearest: [], position: null })
    expect(parseEmbed({ query: '' })).toBeNull()
  })

  it('caps match ids and titles at 120 characters', () => {
    const long = 'x'.repeat(500)
    const r = parseEmbed({ query: 'q', nearest: [{ id: long, title: long, score: 1 }] })!
    expect(r.nearest[0].id).toHaveLength(120)
    expect(r.nearest[0].title).toHaveLength(120)
  })

  it('rows that only link to #latent are not "opened"', () => {
    expect(rowOpensProject('#latent')).toBe(false)
    expect(rowOpensProject(null)).toBe(false)
    expect(rowOpensProject('https://example.com/')).toBe(true)
  })

  it('counts only visible time', () => {
    let s = initialState(0)
    s = reduce(s, { type: 'visibility', visible: false, at: 10_000 })
    s = reduce(s, { type: 'visibility', visible: true, at: 50_000 })
    expect(secondsOnPage(s, 55_000)).toBe(15)
  })

  it('formats durations and dates; derives the issue number from the date', () => {
    expect(formatDuration(42)).toBe('42 s')
    expect(formatDuration(185)).toBe('3 min 05 s')
    expect(formatDate(new Date(2026, 11, 8))).toBe('8 December 2026')
    expect(issueNumber(new Date(2026, 11, 8))).toBe('26.342')
    expect(issueNumber(new Date(2027, 0, 1))).toBe('27.001')
  })
})

describe('poster model', () => {
  const now = new Date(2026, 11, 8)

  it('normalises map points into the unit square', () => {
    const pts = normalisePoints(items)
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(1)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1)
    }
    expect(pts[0].y).toBeGreaterThan(pts[1].y) // y flipped: larger y is higher on the page
    expect(normalisePoints([])).toEqual([])
  })

  it('composes the text from a busy visit', () => {
    const state = run([
      { type: 'section', id: 'hero' },
      { type: 'section', id: 'work' },
      { type: 'open', id: 'b' },
      { type: 'embed', detail: { query: 'voice agents', nearest: [{ id: 'a', title: 'Alpha', score: 0.912 }], position: [0.4, 0.4, 0] } },
    ])
    const m = buildPosterModel({ state, items, now, nowMs: 66_000, upwork: false })
    expect(m.issue).toBe('26.342')
    expect(m.dateLine).toBe('Printed for you on 8 December 2026')
    expect(m.opened).toEqual(['Beta'])
    expect(m.query).toBe('voice agents')
    expect(m.matches).toEqual([{ rank: '01', title: 'Alpha', percent: '91%' }])
    expect(m.trail.map((t) => t.kind)).toEqual(['open', 'query'])
    expect(m.sectionsLine).toBe('2 of 7 sections read')
    expect(m.url).toBe('varunkumarsaxena.tech')
    expect(m.isEmpty).toBe(false)
  })

  it('has a graceful empty state', () => {
    const m = buildPosterModel({ state: initialState(0), items, now, nowMs: 3000, upwork: false })
    expect(m.isEmpty).toBe(true)
    const { ctx, texts } = fakeCtx()
    drawPoster(ctx, m)
    expect(texts).toContain('Vol. 01')
    expect(texts).toContain('A quiet read.')
    expect(texts).toContain('No trail yet. The map is waiting.')
  })

  it('draws both plates, misregistered, with multiply blending', () => {
    const state = run([{ type: 'open', id: 'a' }, { type: 'open', id: 'b' }])
    const { ctx, calls, texts } = fakeCtx()
    drawPoster(ctx, buildPosterModel({ state, items, now, nowMs: 9000, upwork: false }))
    const fills = calls.filter((c) => c.op === 'fillRect')
    expect(fills[0].args).toEqual([0, 0, POSTER_W, POSTER_H])
    const translate = calls.find((c) => c.op === 'translate')!
    expect(translate.args).not.toEqual([0, 0])
    expect(calls.filter((c) => c.op === 'save')).toHaveLength(2)
    expect(texts).toContain('Vol. 01')
    expect(texts).toContain('Printed for you on 8 December 2026')
    expect(texts.some((t) => t.includes('26.342'))).toBe(true)
    expect(calls.some((c) => c.op === 'arc')).toBe(true)
  })

  for (const upwork of [false, true]) {
    it(`has no contact details on the poster (${upwork ? 'Upwork' : 'main'} build)`, () => {
      const state = run([{ type: 'embed', detail: { query: 'hire', nearest: [], position: [0.1, 0.1, 0] } }])
      const { ctx, texts } = fakeCtx()
      const m = buildPosterModel({ state, items, now, nowMs: 5000, upwork })
      drawPoster(ctx, m)
      expect(findContactDetails(texts.join('\n'))).toEqual([])
      expect(texts.join(' ')).not.toMatch(/@|linkedin|mailto|tel:/i)
      expect(texts).toContain(upwork ? 'varunkumarsaxena.tech/upwork' : 'varunkumarsaxena.tech')
    })
  }
})

describe('poster helpers', () => {
  const measure = (s: string) => s.length * 10
  it('wraps and truncates text', () => {
    expect(wrapLines(measure, 'one two three four', 80, 5)).toEqual(['one two', 'three', 'four'])
    const cut = wrapLines(measure, 'one two three four five six', 80, 2)
    expect(cut).toHaveLength(2)
    expect(cut[1].endsWith('…')).toBe(true)
    expect(wrapLines(measure, 'supercalifragilistic', 50, 2)).toEqual(['supercalifragilistic'])
  })
  it('fits a font to a width', () => {
    expect(fitSize(500, 400, 1000)).toBe(400)
    expect(fitSize(2000, 400, 1000)).toBe(200)
  })
  it('the PRNG and halftone are deterministic', () => {
    expect([rng(7)(), rng(7)()]).toEqual([rng(7)(), rng(7)()])
    expect(halftoneDots(0, 0, 100, 10, 0.2)).toEqual(halftoneDots(0, 0, 100, 10, 0.2))
    const d = halftoneDots(0, 0, 100, 10, 0)
    expect(d.length).toBeGreaterThan(200)
    expect(d.every(([x, y]) => Math.hypot(x, y) <= 100 + 1e-6)).toBe(true)
  })
})

describe('pdf', () => {
  // A 3x2 baseline JPEG header: SOI, SOF0 with height 2 and width 3, EOI.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 2, 0, 3, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0, 0xff, 0xd9])
  it('reads the JPEG size', () => {
    expect(readJpegSize(jpeg)).toEqual({ width: 3, height: 2 })
    expect(() => readJpegSize(new Uint8Array([1, 2, 3]))).toThrow()
  })
  it('wraps a JPEG in a one-page A4 PDF with correct xref offsets', () => {
    const pdf = pdfFromJpeg(jpeg, 'Test (x)')
    const text = new TextDecoder('latin1').decode(pdf)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/Filter /DCTDecode')
    expect(text).toContain('/Width 3 /Height 2')
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]')
    expect(text).toContain('/Title (Test x)')
    const start = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(start, start + 4)).toBe('xref')
    const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    entries.forEach((off, i) => expect(text.slice(off, off + 7)).toBe(`${i + 1} 0 obj`))
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true)
  })
})
