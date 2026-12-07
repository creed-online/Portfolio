import { describe, expect, it } from 'vitest'
import rawText from '../public/data/projects.embedded.json?raw'
import { validateEmbeddedData, type EmbeddedData, type EmbeddedProject } from '../src/data/projects'
import { cosine } from '../src/data/vectors'
import { projectUrl } from '../src/data/links'
import { buildWorkRows, latentCaption, nearestNeighbour, rowTag } from '../src/ui/work'

describe('cosine', () => {
  it('is 1 for parallel, 0 for orthogonal, -1 for opposite vectors', () => {
    expect(cosine([1, 2, 3], [2, 4, 6])).toBeCloseTo(1)
    expect(cosine([1, 0], [0, 5])).toBe(0)
    expect(cosine([1, 1], [-1, -1])).toBeCloseTo(-1)
  })
  it('ignores magnitude', () => {
    expect(cosine([3, 4], [0.3, 0.4])).toBeCloseTo(1)
    expect(cosine([1, 0], [1, 1])).toBeCloseTo(Math.SQRT1_2)
  })
  it('returns 0 for a zero vector', () => {
    expect(cosine([0, 0], [1, 2])).toBe(0)
  })
})

describe('nearestNeighbour', () => {
  const v = (id: string, embedding: number[]) => ({ id, embedding })
  const items = [v('a', [1, 0, 0]), v('b', [0.9, 0.1, 0]), v('c', [0, 1, 0]), v('d', [-1, 0, 0])]

  it('picks the highest cosine similarity, never the item itself', () => {
    expect(nearestNeighbour(items[0], items)?.id).toBe('b')
    expect(nearestNeighbour(items[1], items)?.id).toBe('a')
    expect(nearestNeighbour(items[2], items)?.id).toBe('b')
  })
  it('uses direction, not distance', () => {
    const far = [v('x', [1, 0]), v('near', [0.5, 0.5]), v('far', [100, 1])]
    expect(nearestNeighbour(far[0], far)?.id).toBe('far')
  })
  it('keeps the earlier item on ties and returns null when alone', () => {
    const tie = [v('x', [1, 0]), v('p', [2, 0]), v('q', [3, 0])]
    expect(nearestNeighbour(tie[0], tie)?.id).toBe('p')
    expect(nearestNeighbour(items[0], [items[0]])).toBeNull()
  })
})

function item(over: Partial<EmbeddedProject> & Pick<EmbeddedProject, 'id'>): EmbeddedProject {
  return {
    title: over.id.toUpperCase(),
    summary: '',
    description: '',
    tags: [],
    links: { demo: '', github: '' },
    year: 2024,
    kind: 'project',
    position: [0, 0, 0],
    cluster: 0,
    embedding: [1, 0],
    ...over,
  }
}

describe('buildWorkRows', () => {
  const data: EmbeddedData = {
    meta: { model: 'm', dims: 2, method: 'umap', seed: 1, generatedAt: '' },
    clusters: [
      { id: 0, name: 'Full Stack', size: 2 },
      { id: 3, name: 'LLM & Agents', size: 2 },
    ],
    items: [
      item({ id: 'old', year: 2022, embedding: [0, 1] }),
      item({ id: 'rag', year: 2026, cluster: 3, embedding: [1, 0.1] }),
      item({ id: 'skill', kind: 'skill', year: 2027, cluster: 3, embedding: [1, 0.12] }),
      item({ id: 'mid1', year: 2024, embedding: [0.2, 1] }),
      item({ id: 'mid2', year: 2024, cluster: 7, embedding: [1, 1] }),
      item({ id: 'tool', kind: 'tool', year: 2020, embedding: [0.05, 1] }),
    ],
  }
  const rows = buildWorkRows(data)

  it('keeps projects only, newest first, stable within a year', () => {
    expect(rows.map((r) => r.id)).toEqual(['rag', 'mid1', 'mid2', 'old'])
    expect(rows.map((r) => r.year)).toEqual([2026, 2024, 2024, 2022])
  })
  it('numbers rows with two digits', () => {
    expect(rows.map((r) => r.n)).toEqual(['01', '02', '03', '04'])
  })
  it('names clusters and falls back to a dash for unknown ids', () => {
    expect(rows.map((r) => r.cluster)).toEqual(['LLM & Agents', 'Full Stack', '—', 'Full Stack'])
  })
  it('finds the nearest skill or tool, never another project', () => {
    expect(rows[0].neighbour).toBe('SKILL')
    expect(rows[1].neighbour).toBe('TOOL') // mid1 is closer to old (a project) than to the tool
    expect(rows[3].neighbour).toBe('TOOL')
  })
  it('does not mutate the source items order', () => {
    expect(data.items.map((i) => i.id)).toEqual(['old', 'rag', 'skill', 'mid1', 'mid2', 'tool'])
  })
})

describe('work rows from the shipped data', () => {
  const data = validateEmbeddedData(JSON.parse(rawText))
  it('names a different skill on most rows (not the same project every time)', () => {
    const rows = buildWorkRows(data)
    const projects = new Set(data.items.filter((i) => i.kind === 'project').map((i) => i.title))
    for (const r of rows) expect(projects.has(r.neighbour), r.title).toBe(false)
    expect(new Set(rows.map((r) => r.neighbour)).size).toBeGreaterThan(rows.length / 2)
  })
  it('has one row per project, years descending, every neighbour another item', () => {
    const rows = buildWorkRows(data)
    expect(rows).toHaveLength(data.items.filter((i) => i.kind === 'project').length)
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].year).toBeGreaterThanOrEqual(rows[i].year)
    const titles = new Set(data.items.map((i) => i.title))
    for (const r of rows) {
      expect(r.neighbour).not.toBe(r.title)
      expect(titles.has(r.neighbour)).toBe(true)
      expect(r.cluster).not.toBe('—')
    }
  })
  it('writes the Fig. 1 caption from the data', () => {
    expect(latentCaption(data)).toMatch(/^\d+ projects, skills and tools, embedded with MiniLM \(384-d\) and projected with UMAP\./)
  })
})

describe('work rows link out', () => {
  const data = validateEmbeddedData(JSON.parse(rawText))
  const rows = buildWorkRows(data)
  const byId = new Map(data.items.map((it) => [it.id, it]))

  it('gives every row its projectUrl, kind and host', () => {
    for (const r of rows) {
      const it = byId.get(r.id)!
      expect(r.url).toBe(projectUrl(it))
      expect(r.url).toMatch(/^https:\/\//)
      expect(r.kind).toBe(it.links.demo ? 'live' : 'repo')
      expect(r.host).toBe(new URL(r.url!).host.replace(/^www\./, ''))
    }
    expect(rows.find((r) => r.id === 'argoes')?.host).toBe('argoes.app')
  })

  it('tags rows LIVE or REPO', () => {
    expect(rowTag('live')).toBe('LIVE ↗')
    expect(rowTag('repo')).toBe('REPO ↗')
    expect(rowTag(null)).toBe('')
  })
})
