import { describe, expect, it } from 'vitest'
import projects from '../public/data/projects.json' with { type: 'json' }
import embedded from '../public/data/projects.embedded.json' with { type: 'json' }
import { CONTENTS, PAPERS } from '../src/papers/index'
import {
  assemblePapers,
  hostOf,
  nextPaper,
  orderProjects,
  paperNo,
  primaryLink,
  readingMinutes,
  secondaryLink,
  wordCount,
} from '../src/papers/logic'
import { esc, readingText, renderPaperPage } from '../src/papers/render'
import { buildWorkRows, PAPER_IDS, paperHref } from '../src/ui/work'
import type { EmbeddedData } from '../src/data/projects'

// The committed pages, as text (Vite glob import; the test env has no Node typings).
const pages = import.meta.glob<string>('../work/*/index.html', { query: '?raw', import: 'default', eager: true })
const IDS = ['spok1', 'argoes', 'hireturant', 'corp-project-manager', 'raksh-india-portal']

describe('paper content', () => {
  it('has one paper per project, and every required field filled', () => {
    expect(PAPERS.map((p) => p.id).sort()).toEqual([...IDS].sort())
    for (const p of PAPERS) {
      const strings = [p.tagline, p.kicker, p.claim, p.author, p.figure, p.abstract, p.problem, p.method.intro, p.method.caption, p.guardrails.heading, p.guardrails.body, p.title, p.cluster]
      for (const s of strings) expect(s.trim(), `${p.id}: empty field`).not.toBe('')
      expect(p.method.steps.length, p.id).toBeGreaterThanOrEqual(3)
      expect(p.method.steps.every((s) => s.label.trim() !== ''), p.id).toBe(true)
      expect(p.results.length, p.id).toBeGreaterThanOrEqual(1)
      expect(p.results.length, p.id).toBeLessThanOrEqual(4)
      expect(p.stack.length, p.id).toBeGreaterThan(0)
      expect(p.sources.length, p.id).toBeGreaterThan(0)
      expect(p.facts.length, p.id).toBeGreaterThan(0)
      expect(p.year).toBeGreaterThan(2000)
    }
  })

  it('marks at least one guard step in every pipeline (Fig. B caption explains infrared)', () => {
    for (const p of PAPERS) {
      expect(p.method.steps.some((s) => s.guard), p.id).toBe(true)
      expect(p.method.caption.toLowerCase(), p.id).toContain('infrared')
    }
  })

  it('takes every result number from the recorded source facts, with no placeholders', () => {
    for (const p of PAPERS) {
      const facts = p.facts.join(' ').replace(/,(?=\d{3})/g, '')
      for (const r of p.results) {
        expect(r.value.trim(), p.id).not.toBe('')
        expect(r.label.trim(), p.id).not.toBe('')
        expect(`${r.value} ${r.label}`, p.id).not.toMatch(/[[\]{}<>]|TODO|TBD|XX|lorem/i)
        // Every number in the value (10k -> 10000) appears in the facts.
        const nums = r.value.replace(/(\d+)k\b/gi, '$1000').match(/\d+/g) ?? []
        expect(nums.length, `${p.id}: "${r.value}" has no number`).toBeGreaterThan(0)
        for (const n of nums) expect(facts, `${p.id}: ${n} not in facts`).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`))
      }
    }
  })

  it('avoids the banned buzzwords', () => {
    const banned = /\b(leverag\w*|cutting-edge|seamless\w*|robust|passionate|revolutioni\w*|game-chang\w*)\b/i
    for (const p of PAPERS) {
      const text = [p.claim, p.abstract, p.problem, p.method.intro, p.guardrails.body, ...(p.notes ?? [])].join(' ')
      expect(text, p.id).not.toMatch(banned)
    }
  })
})

describe('order and numbering', () => {
  it('matches the work table on the main page, newest first, numbered 01-05', () => {
    const rows = buildWorkRows(embedded as unknown as EmbeddedData)
    expect(PAPERS.map((p) => p.id)).toEqual(rows.map((r) => r.id))
    expect(PAPERS.map((p) => p.no)).toEqual(rows.map((r) => r.n))
    expect(PAPERS.map((p) => p.no)).toEqual(['01', '02', '03', '04', '05'])
  })

  it('orderProjects keeps data order for equal years and drops non-projects', () => {
    const items = [
      { id: 'a', kind: 'project', year: 2025 },
      { id: 's', kind: 'skill', year: 2027 },
      { id: 'b', kind: 'project', year: 2026 },
      { id: 'c', kind: 'project', year: 2026 },
    ]
    expect(orderProjects(items).map((i) => i.id)).toEqual(['b', 'c', 'a'])
    expect(paperNo(0)).toBe('01')
    expect(paperNo(9)).toBe('10')
  })

  it('assemblePapers fails loudly on a missing or orphaned paper', () => {
    const proj = { id: 'x', title: 'X', year: 2026, cluster: 'C', links: { demo: '', github: '' } }
    expect(() => assemblePapers([proj], [])).toThrow(/no paper/)
    expect(() => assemblePapers([], [CONTENTS[0]])).toThrow(/no project/)
  })

  it('takes title, year and links from public/data/projects.json', () => {
    for (const p of PAPERS) {
      const src = projects.find((x) => x.id === p.id)
      expect(src, p.id).toBeDefined()
      expect(p.title).toBe(src?.title)
      expect(p.year).toBe(src?.year)
      expect(p.links).toEqual(src?.links)
    }
  })
})

describe('nextPaper', () => {
  it('cycles through every paper and wraps to the first', () => {
    const seen: string[] = []
    let id = PAPERS[0].id
    for (let i = 0; i < PAPERS.length; i++) {
      seen.push(id)
      id = nextPaper(PAPERS, id).id
    }
    expect(id).toBe(PAPERS[0].id)
    expect(seen).toEqual(PAPERS.map((p) => p.id))
    expect(nextPaper(PAPERS, PAPERS[PAPERS.length - 1].id).no).toBe('01')
  })
  it('throws for an unknown id', () => {
    expect(() => nextPaper(PAPERS, 'nope')).toThrow()
  })
})

describe('reading time', () => {
  it('counts words on whitespace', () => {
    expect(wordCount('')).toBe(0)
    expect(wordCount('   ')).toBe(0)
    expect(wordCount(' one  two\nthree ')).toBe(3)
  })
  it('rounds up at 200 wpm, minimum 1 minute', () => {
    expect(readingMinutes('')).toBe(1)
    expect(readingMinutes(Array(200).fill('w').join(' '))).toBe(1)
    expect(readingMinutes(Array(201).fill('w').join(' '))).toBe(2)
    expect(readingMinutes(Array(100).fill('w').join(' '), 50)).toBe(2)
  })
})

describe('links', () => {
  it('primary is the demo, else GitHub; secondary is GitHub only beside a demo', () => {
    for (const p of PAPERS) {
      expect(primaryLink(p.links)?.href).toBe(p.links.demo || p.links.github)
      expect(secondaryLink(p.links)?.href).toBe(p.links.demo && p.links.github ? p.links.github : undefined)
    }
    expect(primaryLink({ demo: 'https://www.argoes.app/', github: 'g' })?.label).toBe('Open live · argoes.app')
    expect(primaryLink({ demo: '', github: 'https://github.com/x/y' })?.label).toBe('Read the code · GitHub')
    expect(primaryLink({ demo: '', github: '' })).toBeNull()
    expect(hostOf('not a url')).toBe('not a url')
  })
})

describe('generated pages', () => {
  it('escapes HTML', () => {
    expect(esc(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;')
  })

  it('pre-render title, abstract, every section and the right links', () => {
    for (const p of PAPERS) {
      const html = renderPaperPage(p, PAPERS)
      expect(html).toContain(`<title>${esc(p.title)} — Paper No. ${p.no} · Varun Kumar Saxena</title>`)
      expect(html).toContain(esc(p.abstract))
      expect(html).toContain(esc(p.problem))
      expect(html).toContain(esc(p.guardrails.body))
      for (const r of p.results) expect(html).toContain(esc(r.value))
      expect(html).toContain(`<link rel="canonical" href="https://creed-online.github.io/Portfolio/work/${p.id}/" />`)
      expect(html).toContain('<meta property="og:image" content="https://creed-online.github.io/Portfolio/og-image.png" />')
      expect(html).toContain(`Paper No. ${p.no} of 05`)
      expect(html).toContain(`href="${esc(primaryLink(p.links)?.href ?? '')}"`)
      expect(html).toContain(`href="../${nextPaper(PAPERS, p.id).id}/"`)
      expect(html).toContain(`Reading time ${readingMinutes(readingText(p))} min`)
      expect(html).toContain('href="../../"')
      expect(html).not.toMatch(/undefined|\[object Object\]/)
    }
  })

  it('are committed and up to date (run pnpm gen:papers after editing content)', () => {
    expect(Object.keys(pages).sort()).toEqual(IDS.map((id) => `../work/${id}/index.html`).sort())
    for (const p of PAPERS) {
      // Line endings may be CRLF in a Windows checkout (core.autocrlf).
      expect(pages[`../work/${p.id}/index.html`]?.replace(/\r\n/g, '\n'), `work/${p.id}/index.html is stale`).toBe(renderPaperPage(p, PAPERS))
    }
  })
})

describe('paper links from the main page', () => {
  const projectIds = embedded.items.filter((it) => it.kind === 'project').map((it) => it.id)

  it('every project id has a paper page, and paperHref points at it', () => {
    expect(projectIds.length).toBeGreaterThan(0)
    for (const id of projectIds) {
      expect(PAPER_IDS, id).toContain(id)
      expect(paperHref(id)).toBe(`work/${id}/`)
      expect(pages[`../work/${id}/index.html`], `work/${id}/index.html`).toBeTypeOf('string')
      expect(PAPERS.some((p) => p.id === id), id).toBe(true)
    }
    expect([...PAPER_IDS].sort()).toEqual([...projectIds].sort())
  })

  it('has no paper for skills, tools or unknown ids', () => {
    const other = embedded.items.find((it) => it.kind !== 'project')!
    expect(paperHref(other.id)).toBeNull()
    expect(paperHref('nope')).toBeNull()
  })
})
