import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import rawText from '../public/data/projects.embedded.json?raw'
import { validateEmbeddedData } from '../src/data/projects'
import { MAX_SPREAD, spreadFactors, spreadPosition } from '../src/figure/fit'
import { allocLabels, layoutLabels } from '../src/figure/labels'
import { copyText } from '../src/ui/copy'
import { REVEAL_SELECTORS, revealEnabled } from '../src/ui/reveal'

describe('Fig. 1 fills the plot', () => {
  it('stretches x and y so the furthest point sits near the edge, depth untouched', () => {
    const s = spreadFactors([
      [0.5, -0.4, 1],
      [-0.2, 0.1, -1],
    ])
    expect(s[0]).toBeCloseTo(0.95 / 0.5)
    expect(s[1]).toBeCloseTo(0.95 / 0.4)
    expect(spreadPosition([0.5, -0.4, 0.7], s).map((v) => +v.toFixed(6))).toEqual([0.95, -0.95, 0.7])
  })

  it('never shrinks, caps the stretch, and copes with a flat axis', () => {
    expect(spreadFactors([[1, 1, 0]])).toEqual([1, 1])
    expect(spreadFactors([[0.01, 0, 0]])).toEqual([MAX_SPREAD, 1])
  })

  it('on the shipped data, the cloud reaches most of the box on both axes', () => {
    const data = validateEmbeddedData(JSON.parse(rawText))
    const s = spreadFactors(data.items.map((it) => it.position))
    const xs = data.items.map((it) => Math.abs(spreadPosition(it.position, s)[0]))
    const ys = data.items.map((it) => Math.abs(spreadPosition(it.position, s)[1]))
    expect(Math.max(...xs)).toBeGreaterThan(0.9)
    expect(Math.max(...ys)).toBeGreaterThan(0.9)
  })
})

describe('Fig. 1 labels: projects always try above and below', () => {
  // A project dot with other dots hard against its left and right: only above/below are free.
  function boxed(wide: boolean) {
    const L = allocLabels(3)
    const set = (i: number, x: number, y: number, r: number, w: number) => {
      L.x[i] = x
      L.y[i] = y
      L.r[i] = r
      L.w[i] = w
      L.h[i] = 16
    }
    set(0, 200, 100, 6, 120) // the project
    set(1, 230, 100, 5, 0) // dot to the right
    set(2, 170, 100, 5, 0) // dot to the left
    L.wide[0] = wide ? 1 : 0
    layoutLabels(L, [0], 400, 300)
    return L
  }

  it('a wide (project) label moves above its dot instead of disappearing', () => {
    const L = boxed(true)
    expect(L.visible[0]).toBe(1)
    expect(Math.abs(L.side[0])).toBe(2)
  })

  it('other labels still hide when both sides are taken', () => {
    expect(boxed(false).visible[0]).toBe(0)
  })
})

describe('copy email', () => {
  it('copies through the clipboard', async () => {
    let got = ''
    expect(await copyText('a@b.co', { writeText: async (t) => void (got = t) })).toBe(true)
    expect(got).toBe('a@b.co')
  })
  it('reports failure instead of throwing', async () => {
    expect(await copyText('x', undefined)).toBe(false)
    expect(await copyText('x', { writeText: () => Promise.reject(new Error('denied')) })).toBe(false)
  })
})

describe('scroll reveals', () => {
  it('only animate when motion is allowed and the browser can observe', () => {
    expect(revealEnabled(false, true)).toBe(true)
    expect(revealEnabled(true, true)).toBe(false)
    expect(revealEnabled(false, false)).toBe(false)
  })

  it('every selector points at something on the page, never the hero', () => {
    for (const sel of REVEAL_SELECTORS) {
      const cls = sel.split(' ').pop()!.replace(/^\./, '')
      expect(indexHtml, sel).toMatch(new RegExp(`class="([^"]* )?${cls}[" ]`))
      expect(sel).not.toMatch(/hero|portrait/)
    }
  })
})
