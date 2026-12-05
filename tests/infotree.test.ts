import { describe, expect, it } from 'vitest'
import { CONTACT } from '../src/config'
import { projectUrl } from '../src/data/links'
import { buildInfotree, INFOTREE, isExternal, leafArrow, PROJECTS, workLeaves } from '../src/infotree/data'
import { COMPACT, elbow, highlightPaths, layoutTree, rootLabelY, WIDE } from '../src/infotree/layout'
import { captionText, highlightTokens, leafKey, parseLeafKey } from '../src/infotree/render'

describe('layoutTree', () => {
  // The mockup's tree: 2, 4 and 5 leaves.
  const t = layoutTree([2, 4, 5])

  it('puts leaves on a 56px grid with a 28px gap between clusters', () => {
    expect(t.clusters.map((c) => c.leaves.map((l) => l.y))).toEqual([
      [28, 84],
      [168, 224, 280, 336],
      [420, 476, 532, 588, 644],
    ])
    expect(t.clusters[1].leaves[0].top).toBe(140)
    expect(t.leafCount).toBe(11)
  })

  it('centres each cluster on its leaves and the root on the outer clusters', () => {
    expect(t.clusters.map((c) => c.y)).toEqual([56, 252, 532])
    expect(t.rootY).toBe((56 + 532) / 2)
  })

  it('keeps the root label clear of the root → cluster lines', () => {
    // Mockup tree: nothing near the root, so the label sits 16px above it.
    expect(t.rootLabelY).toBe(294 - 16)
    // 2, 4, 3 leaves: cluster B (y 252) runs right where the label would be, so it goes below.
    const n = layoutTree([2, 4, 3])
    expect(n.rootY).toBe(266)
    expect(n.rootLabelY).toBe(266 + 26)
    expect(rootLabelY(100, [84, 126])).toBe(84)
  })

  it('sums rows and gaps for the height', () => {
    expect(t.height).toBe(11 * 56 + 2 * 28)
    expect(layoutTree([1]).height).toBe(56)
  })

  it('draws elbows root → cluster and cluster → leaf at the mockup x positions', () => {
    expect(elbow(1, 2, 3, 4)).toBe('M1 2 V3 H4')
    expect(elbow(1, 2, 2, 4)).toBe('M1 2 H4')
    expect(layoutTree([3]).clusters[0].leaves[1].path).toBe('M250 84 H470')
    expect(t.clusters[0].path).toBe('M8 294 V56 H250')
    expect(t.clusters[2].leaves[4].path).toBe('M250 532 V644 H470')
  })

  it('uses the given metrics', () => {
    const c = layoutTree([2], COMPACT)
    expect(c.metrics).toBe(COMPACT)
    expect(c.clusters[0].leaves[0].path).toBe(`M${COMPACT.clusterX} 56 V28 H${COMPACT.leafX}`)
    expect(COMPACT.listX).toBeGreaterThan(COMPACT.leafX)
    expect(WIDE).toMatchObject({ rowH: 56, clusterGap: 28, rootX: 8, clusterX: 250, leafX: 470, listX: 500 })
  })

  it('rejects empty trees and clusters', () => {
    expect(() => layoutTree([])).toThrow()
    expect(() => layoutTree([2, 0])).toThrow()
  })
})

describe('highlight', () => {
  const t = layoutTree([2, 4, 5])

  it('traces root → cluster → leaf', () => {
    expect(highlightPaths(t, 1, 2)).toEqual(['M8 294 V252 H250', 'M250 252 V280 H470'])
    expect(highlightPaths(t, 3, 0)).toBeNull()
    expect(highlightPaths(t, 0, 2)).toBeNull()
  })

  it('lights the root, the cluster and the leaf', () => {
    expect(highlightTokens(2, 0)).toEqual(['root', 'c2', 'l2-0'])
  })

  it('round-trips leaf keys', () => {
    expect(parseLeafKey(leafKey(1, 3))).toEqual([1, 3])
    expect(parseLeafKey('x')).toBeNull()
    expect(parseLeafKey(null)).toBeNull()
  })
})

describe('infotree data', () => {
  const leaves = INFOTREE.flatMap((c) => c.leaves)

  it('has four non-empty clusters and an href on every leaf', () => {
    expect(INFOTREE.map((c) => c.key)).toEqual(['A', 'B', 'C', 'D'])
    for (const c of INFOTREE) expect(c.leaves.length).toBeGreaterThan(0)
    for (const l of leaves) {
      expect(l.href).toMatch(/\S/)
      expect(l.title).toMatch(/\S/)
      expect(['edu', 'cert', 'link']).toContain(l.kind)
    }
  })

  it('has exactly one primary leaf, the email from CONTACT', () => {
    const primary = leaves.filter((l) => l.primary)
    expect(primary).toHaveLength(1)
    expect(primary[0].href).toBe(`mailto:${CONTACT.email}`)
  })

  it('takes LinkedIn from CONTACT and links GitHub to creed-online', () => {
    expect(leaves.find((l) => l.title === 'LinkedIn')?.href).toBe(CONTACT.linkedin)
    expect(leaves.find((l) => l.title === 'GitHub')?.href).toBe('https://github.com/creed-online')
  })

  it('always shows Resume.pdf: public/Resume.pdf by default, CONTACT.cv when set', () => {
    const base = { email: 'a@b.c', github: 'https://github.com/x', linkedin: 'https://www.linkedin.com/in/y/' }
    const without = buildInfotree(base, '/Portfolio/').flatMap((c) => c.leaves)
    const def = without.find((l) => l.title === 'Resume.pdf')
    expect(def?.href).toBe('/Portfolio/Resume.pdf')
    expect(def && leafArrow(def)).toBe('↓')
    const cv = buildInfotree({ ...base, cv: 'cv.pdf' }, '/Portfolio/')
      .flatMap((c) => c.leaves)
      .find((l) => l.title === 'Resume.pdf')
    expect(cv?.href).toBe('/Portfolio/cv.pdf')
    expect(without.find((l) => l.title === 'LinkedIn')?.meta).toBe('y')
  })

  it('picks arrows by kind and flags external links', () => {
    expect(leafArrow({ title: '', meta: '', href: '#', kind: 'cert' })).toBe('✓')
    expect(leafArrow({ title: '', meta: '', href: '#', kind: 'edu' })).toBe('↗')
    expect(leafArrow({ title: '', meta: '', href: 'mailto:x', kind: 'link', primary: true })).toBe('→')
    expect(isExternal('https://github.com/creed-online')).toBe(true)
    expect(isExternal('mailto:a@b.c')).toBe(false)
    expect(isExternal('#')).toBe(false)
  })

  it('captions the leaf and cluster counts', () => {
    expect(captionText(INFOTREE)).toBe(`Fig. 2 — ward linkage over ${leaves.length} leaves · 4 clusters`)
    // A 1, B 3, C 4 (Email, GitHub, LinkedIn, Resume), D one per linked project.
    expect(INFOTREE.map((c) => c.leaves.length)).toEqual([1, 3, 4, PROJECTS.filter((p) => p.kind === 'project').length])
  })

  it('lists ARGOES once, under D. Work, not again under C. Elsewhere', () => {
    const c = INFOTREE.find((x) => x.key === 'C')!
    expect(c.leaves.map((l) => l.title)).toEqual(['Email', 'GitHub', 'LinkedIn', 'Resume.pdf'])
    expect(leaves.filter((l) => /argoes/i.test(l.title))).toHaveLength(1)
  })

  it('D. Work has one leaf per project, newest first, each opening projectUrl', () => {
    const d = INFOTREE.find((c) => c.key === 'D')!
    expect(d.name).toBe('Work')
    const projects = PROJECTS.filter((p) => p.kind === 'project')
    expect(d.leaves).toHaveLength(projects.length)
    const order = [...projects].sort((a, b) => b.year - a.year)
    expect(d.leaves.map((l) => l.title)).toEqual(order.map((p) => p.title))
    d.leaves.forEach((l, i) => {
      expect(l.href).toBe(projectUrl(order[i]))
      expect(isExternal(l.href)).toBe(true)
      expect(leafArrow(l)).toBe('↗')
      expect(l.primary).toBeFalsy()
    })
    expect(d.leaves.find((l) => l.title === 'ARGOES')?.meta).toBe('argoes.app · live')
    expect(d.leaves.find((l) => l.title === 'spok1')?.meta).toBe('github · repo')
  })

  it('builds Work leaves from any project list and drops an empty Work cluster', () => {
    const p = (id: string, year: number, demo: string, github: string, kind = 'project') => ({ id, title: id, year, kind, links: { demo, github } })
    const leaves = workLeaves([p('a', 2024, '', 'https://github.com/x/a'), p('b', 2026, 'https://www.b.dev', ''), p('s', 2027, '', '', 'skill'), p('n', 2027, '', '')])
    expect(leaves.map((l) => [l.title, l.meta, l.href])).toEqual([
      ['b', 'b.dev · live', 'https://www.b.dev'],
      ['a', 'github · repo', 'https://github.com/x/a'],
    ])
    const base = { email: 'a@b.c', github: 'https://github.com/x', linkedin: 'https://www.linkedin.com/in/y/' }
    expect(buildInfotree(base, '/', []).map((c) => c.key)).toEqual(['A', 'B', 'C'])
  })
})
