import { describe, expect, it } from 'vitest'
import rawText from '../public/data/projects.embedded.json?raw'
import { rankProjects, scoreItem, tokenize, type Searchable } from '../src/latent/search'

const item = (id: string, over: Partial<Searchable> = {}): Searchable => ({
  id,
  title: '',
  summary: '',
  description: '',
  tags: [],
  ...over,
})

const items: Searchable[] = [
  item('desc-only', { description: 'A small chatbot hidden in the description.' }),
  item('title', { title: 'Chatbot for support' }),
  item('tag', { tags: ['Chatbot', 'Python'] }),
  item('summary', { summary: 'Answers questions like a chatbot would.' }),
  item('none', { title: 'Kubernetes platform', tags: ['Infra'] }),
]

describe('tokenize', () => {
  it('lowercases and splits on non-alphanumerics', () => {
    expect(tokenize('RAG-Assistant, v2 (FastAPI)')).toEqual(['rag', 'assistant', 'v2', 'fastapi'])
    expect(tokenize('   ')).toEqual([])
  })
})

describe('rankProjects', () => {
  it('weights title > tags > summary > description', () => {
    expect(rankProjects('chatbot', items).map((r) => r.id)).toEqual(['title', 'tag', 'summary', 'desc-only'])
  })

  it('is case-insensitive', () => {
    expect(rankProjects('CHATBOT', items)).toEqual(rankProjects('chatbot', items))
  })

  it('returns nothing for an empty or unmatched query', () => {
    expect(rankProjects('', items)).toEqual([])
    expect(rankProjects('   ', items)).toEqual([])
    expect(rankProjects('zebra', items)).toEqual([])
  })

  it('matches prefixes and stems', () => {
    const list = [item('a', { title: 'Chat with documents' }), item('b', { title: 'Kubernetes' })]
    expect(rankProjects('chatbot', list).map((r) => r.id)).toEqual(['a'])
    expect(rankProjects('kube', list).map((r) => r.id)).toEqual(['b'])
  })

  it('prefers items that cover every query token', () => {
    const list = [
      item('one-word-lots', { title: 'Python', tags: ['Python'], summary: 'python python' }),
      item('both', { title: 'Python', tags: ['Docker'] }),
    ]
    expect(rankProjects('python docker', list)[0].id).toBe('both')
  })

  it('ignores stop words unless that is all there is', () => {
    expect(scoreItem('the chatbot', items[1])).toBe(scoreItem('chatbot', items[1]))
    expect(scoreItem('the', item('x', { title: 'The thing' }))).toBeGreaterThan(0)
  })

  it('keeps input order on ties', () => {
    const list = [item('x', { tags: ['go'] }), item('y', { tags: ['go'] })]
    expect(rankProjects('go', list).map((r) => r.id)).toEqual(['x', 'y'])
  })

  it('finds the right projects in the committed data', () => {
    const data = JSON.parse(rawText) as { items: Searchable[] }
    expect(rankProjects('rag', data.items)[0].id).toBe('rag-assistant')
    expect(rankProjects('docker', data.items)[0].id).toBe('docker')
    expect(rankProjects('kubernetes', data.items).map((r) => r.id)).toContain('k8s-platform')
  })
})
