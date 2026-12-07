// The shipped attention.json is valid, refers to real items and matches the marked phrases in index.html.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { MIN_SCORE, validateAttention } from '../src/attention/math.ts'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const att = JSON.parse(read('../public/data/attention.json'))
const items = JSON.parse(read('../public/data/projects.embedded.json')).items
const html = read('../index.html')

describe('attention.json', () => {
  it('validates against the item ids', () => {
    expect(validateAttention(att, new Set(items.map((i) => i.id)))).not.toBeNull()
  })
  it('says where the scores came from', () => {
    expect(['computed', 'approximate']).toContain(att.meta.source)
  })
  it('has 5 to 8 phrases and each is marked in the About copy, text unchanged', () => {
    expect(att.phrases.length).toBeGreaterThanOrEqual(5)
    expect(att.phrases.length).toBeLessThanOrEqual(8)
    const about = html.slice(html.indexOf('id="about"'), html.indexOf('id="infotree"'))
    for (const p of att.phrases) {
      const m = about.match(new RegExp(`<span data-attn="${p.id}">([^<]*)</span>`))
      expect(m, p.id).not.toBeNull()
      expect(m[1]).toBe(p.text)
    }
  })
  it('the span markup adds no visible text', () => {
    const about = html.slice(html.indexOf('id="about"'), html.indexOf('id="infotree"'))
    expect(about.replace(/<[^>]+>/g, '')).toContain('I like building systems that run on their own, with guardrails.')
  })
})

describe('attention.json at runtime', () => {
  it('every phrase keeps at least one thread above the minimum score', () => {
    for (const p of att.phrases) expect(p.top.some((t) => t.score >= MIN_SCORE), p.id).toBe(true)
  })
})

describe('attention CSS', () => {
  const css = read('../src/style.css')
  const rule = (sel) => css.slice(css.indexOf(`
${sel} {`)).split('}')[0]
  it('draws label text in ink, not infrared (contrast)', () => {
    const label = rule('.attn__label')
    expect(label).toMatch(/fill:\s*var\(--ink\)/)
    expect(label).not.toMatch(/fill:\s*var\(--infrared\)/)
    expect(rule('.attn__arc')).toMatch(/stroke:\s*var\(--infrared\)/)
  })
  it('sits below the figure info panel and toast (z-index 60)', () => {
    expect(rule('.attn-layer')).toMatch(/z-index:\s*55;/)
  })
})

