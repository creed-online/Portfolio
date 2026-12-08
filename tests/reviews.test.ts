import { describe, expect, it } from 'vitest'
import { fetchReviews, headers, listUrl, readConfig, submitReview, type FetchLike } from '../src/reviews/api'
import {
  LIMITS,
  aggregate,
  byline,
  isBot,
  needsFold,
  len,
  reviewLinkAttrs,
  reviewsMode,
  normalise,
  parseRow,
  parseRows,
  reportsLabel,
  stars,
  starsLabel,
  toPayload,
  validate,
  type ReviewInput,
} from '../src/reviews/model'

const good: ReviewInput = {
  name: 'Anita Rao',
  role: 'Product lead',
  company: 'Northwind',
  project: 'Support assistant',
  rating: '5',
  body: 'Varun shipped it on time and explained every trade-off.',
  linkedin: 'https://www.linkedin.com/in/anita',
  website: '',
}
const cfg = { url: 'https://abc.supabase.co', anonKey: 'eyJ-anon-key' }

describe('validate', () => {
  it('accepts a good report and an empty optional set', () => {
    expect(validate(good)).toEqual({})
    expect(validate({ ...good, role: '', company: '', linkedin: '' })).toEqual({})
  })
  it('name 2..80', () => {
    expect(validate({ ...good, name: 'A' }).name).toBeDefined()
    expect(validate({ ...good, name: ' A ' }).name).toBeDefined()
    expect(validate({ ...good, name: 'Al' }).name).toBeUndefined()
    expect(validate({ ...good, name: 'x'.repeat(80) }).name).toBeUndefined()
    expect(validate({ ...good, name: 'x'.repeat(81) }).name).toBeDefined()
  })
  it('role and company at most 80, project 1..120', () => {
    expect(validate({ ...good, role: 'x'.repeat(81) }).role).toBeDefined()
    expect(validate({ ...good, company: 'x'.repeat(81) }).company).toBeDefined()
    expect(validate({ ...good, project: '' }).project).toBeDefined()
    expect(validate({ ...good, project: 'x'.repeat(120) }).project).toBeUndefined()
    expect(validate({ ...good, project: 'x'.repeat(121) }).project).toBeDefined()
  })
  it('rating is a whole number 1..5', () => {
    for (const r of ['', '0', '6', '2.5', 'abc', -1, 0, 6, 3.2]) expect(validate({ ...good, rating: r }).rating).toBeDefined()
    for (const r of ['1', '5', 1, 5]) expect(validate({ ...good, rating: r }).rating).toBeUndefined()
  })
  it('body 20..1200 after trimming', () => {
    expect(validate({ ...good, body: 'x'.repeat(19) }).body).toBeDefined()
    expect(validate({ ...good, body: '   ' + 'x'.repeat(19) + '   ' }).body).toBeDefined()
    expect(validate({ ...good, body: 'x'.repeat(20) }).body).toBeUndefined()
    expect(validate({ ...good, body: 'x'.repeat(LIMITS.bodyMax) }).body).toBeUndefined()
    expect(validate({ ...good, body: 'x'.repeat(LIMITS.bodyMax + 1) }).body).toBeDefined()
  })
  it('linkedin must be an https profile link on the allowed hosts', () => {
    const li = (u: string) => validate({ ...good, linkedin: u }).linkedin
    expect(li('https://linkedin.com/in/a')).toBeUndefined()
    expect(li('https://in.linkedin.com/in/a')).toBeUndefined()
    expect(li('http://www.linkedin.com/in/a')).toBeDefined()
    expect(li('https://evil.com/www.linkedin.com/')).toBeDefined()
    expect(li('https://wwww.linkedin.com/in/a')).toBeDefined()
    expect(li('javascript:alert(1)')).toBeDefined()
  })
})

describe('code point lengths (match SQL char_length)', () => {
  it('len counts an emoji as one', () => {
    expect(len('😀')).toBe(1)
    expect('😀'.length).toBe(2)
    expect(len('a😀b')).toBe(3)
  })
  it('limits apply to code points, not UTF-16 units', () => {
    expect(validate({ ...good, name: '😀'.repeat(2) }).name).toBeUndefined()
    expect(validate({ ...good, name: '😀'.repeat(80) }).name).toBeUndefined()
    expect(validate({ ...good, name: '😀'.repeat(81) }).name).toBeDefined()
    expect(validate({ ...good, role: '😀'.repeat(80) }).role).toBeUndefined()
    expect(validate({ ...good, project: '😀'.repeat(120) }).project).toBeUndefined()
    expect(validate({ ...good, body: '😀'.repeat(20) }).body).toBeUndefined()
    expect(validate({ ...good, body: '😀'.repeat(19) }).body).toBeDefined()
    expect(validate({ ...good, body: '😀'.repeat(1200) }).body).toBeUndefined()
    expect(validate({ ...good, body: '😀'.repeat(1201) }).body).toBeDefined()
  })
  it('the fold threshold counts code points too', () => {
    expect(needsFold('😀'.repeat(150))).toBe(false)
  })
})

describe('profile links', () => {
  it('reviewLinkAttrs sets a safe, nofollow rel', () => {
    expect(reviewLinkAttrs('https://www.linkedin.com/in/a')).toEqual({
      href: 'https://www.linkedin.com/in/a',
      target: '_blank',
      rel: 'noopener noreferrer nofollow ugc',
    })
  })
  it('reviewLinkAttrs rejects anything else', () => {
    for (const u of ['', 'javascript:alert(1)', 'http://www.linkedin.com/in/a', 'https://evil.com/', 'https://x.linkedin.com.evil.com/']) {
      expect(reviewLinkAttrs(u)).toBeNull()
    }
  })
})

describe('reviewsMode', () => {
  it('main build: form and links when configured', () => {
    expect(reviewsMode(false, true)).toEqual({ form: true, links: true })
    expect(reviewsMode(false, false)).toEqual({ form: false, links: true })
  })
  it('Upwork build: read-only, no form, no links', () => {
    expect(reviewsMode(true, true)).toEqual({ form: false, links: false })
    expect(reviewsMode(true, false)).toEqual({ form: false, links: false })
  })
})

describe('normalise and isBot', () => {
  it('trims and collapses spaces, keeps body line breaks', () => {
    const n = normalise({ ...good, name: '  Anita   Rao ', body: 'a  b\r\n\r\n\r\n\r\nc' })
    expect(n.name).toBe('Anita Rao')
    expect(n.body).toBe('a b\n\nc')
  })
  it('detects a filled honeypot', () => {
    expect(isBot({ ...good, website: 'http://spam' })).toBe(true)
    expect(isBot({ ...good, website: '  ' })).toBe(false)
    expect(isBot(good)).toBe(false)
  })
})

describe('toPayload', () => {
  it('never includes approved or the honeypot, even when given', () => {
    const p = toPayload({ ...good, website: 'bot', approved: true } as ReviewInput)
    expect(Object.keys(p).sort()).toEqual(['body', 'company', 'linkedin', 'name', 'project', 'rating', 'role'])
    expect(p).not.toHaveProperty('approved')
    expect(p).not.toHaveProperty('website')
    expect(p.rating).toBe(5)
  })
  it('turns empty optionals into null', () => {
    const p = toPayload({ ...good, role: '', company: ' ', linkedin: '' })
    expect(p.role).toBeNull()
    expect(p.company).toBeNull()
    expect(p.linkedin).toBeNull()
  })
})

describe('parseRow(s)', () => {
  const row = { id: 'x1', created_at: '2026-01-02T00:00:00Z', name: 'A B', role: null, company: 'Co', project: 'P', rating: 4, body: 'Great to work with.', linkedin: null }
  it('accepts a good row and fills missing strings', () => {
    const r = parseRow(row)
    expect(r).toMatchObject({ name: 'A B', role: '', company: 'Co', rating: 4, profile: '' })
  })
  it('rejects junk', () => {
    for (const bad of [null, undefined, 'x', 5, [], {}, { ...row, rating: 6 }, { ...row, rating: 0 }, { ...row, rating: '5' }, { ...row, rating: 2.5 }, { ...row, name: '' }, { ...row, name: 5 }, { ...row, body: '' }, { ...row, body: 'x'.repeat(5000) }, { ...row, created_at: 'nope' }]) {
      expect(parseRow(bad)).toBeNull()
    }
  })
  it('drops a linkedin value that is not a profile link', () => {
    expect(parseRow({ ...row, linkedin: 'javascript:alert(1)' })?.profile).toBe('')
    expect(parseRow({ ...row, linkedin: 'https://www.linkedin.com/in/a' })?.profile).toBe('https://www.linkedin.com/in/a')
  })
  it('keeps markup as plain text (rendering uses textContent)', () => {
    expect(parseRow({ ...row, name: '<img src=x onerror=1>' })?.name).toBe('<img src=x onerror=1>')
  })
  it('parseRows tolerates non-arrays, skips junk, caps at 50', () => {
    expect(parseRows({ message: 'error' })).toEqual([])
    expect(parseRows(null)).toEqual([])
    expect(parseRows([row, 'junk', { ...row, rating: 9 }, row])).toHaveLength(2)
    expect(parseRows(Array.from({ length: 80 }, (_, i) => ({ ...row, id: String(i) })))).toHaveLength(50)
  })
})

describe('aggregate, stars, labels', () => {
  it('empty', () => expect(aggregate([])).toEqual({ count: 0, average: '', rounded: 0 }))
  it('average to one decimal', () => {
    expect(aggregate([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toEqual({ count: 3, average: '4.3', rounded: 4 })
    expect(aggregate([{ rating: 5 }])).toEqual({ count: 1, average: '5.0', rounded: 5 })
    expect(aggregate([{ rating: 1 }, { rating: 2 }])).toMatchObject({ average: '1.5', rounded: 2 })
  })
  it('stars', () => {
    expect(stars(5)).toBe('★★★★★')
    expect(stars(0)).toBe('☆☆☆☆☆')
    expect(stars(3)).toBe('★★★☆☆')
    expect(stars(9)).toBe('★★★★★')
    expect(stars(-2)).toBe('☆☆☆☆☆')
    expect(stars(NaN)).toBe('☆☆☆☆☆')
    expect(starsLabel(5)).toBe('5 out of 5')
    expect(starsLabel(2.4)).toBe('2 out of 5')
  })
  it('labels', () => {
    expect(reportsLabel(1)).toBe('1 report')
    expect(reportsLabel(3)).toBe('3 reports')
    expect(needsFold('x'.repeat(100))).toBe(false)
    expect(needsFold('x'.repeat(400))).toBe(true)
    expect(byline({ role: 'CTO', company: 'Acme' })).toBe('CTO · Acme')
    expect(byline({ role: '', company: 'Acme' })).toBe('Acme')
    expect(byline({ role: '', company: '' })).toBe('')
  })
})

describe('config', () => {
  it('missing values mean not configured (no form, no throw)', () => {
    expect(readConfig({})).toBeNull()
    expect(readConfig({ VITE_SUPABASE_URL: 'https://a.supabase.co' })).toBeNull()
    expect(readConfig({ VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
    expect(readConfig({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
    expect(readConfig({ VITE_SUPABASE_URL: 'not a url', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
    expect(readConfig({ VITE_SUPABASE_URL: 5, VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
  })
  it('trims and drops the trailing slash', () => {
    expect(readConfig({ VITE_SUPABASE_URL: ' https://a.supabase.co/ ', VITE_SUPABASE_ANON_KEY: ' k ' })).toEqual({ url: 'https://a.supabase.co', anonKey: 'k' })
  })
})

interface Call {
  url: string
  init: RequestInit
}
function fake(status: number, body: unknown = []): { f: FetchLike; calls: Call[] } {
  const calls: Call[] = []
  const f: FetchLike = async (url, init = {}) => {
    calls.push({ url, init })
    return new Response(status === 201 ? null : JSON.stringify(body), { status })
  }
  return { f, calls }
}

describe('api', () => {
  it('GET: right URL and auth headers', async () => {
    const { f, calls } = fake(200, [])
    await fetchReviews(cfg, f)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(listUrl(cfg))
    expect(calls[0].url).toMatch(/^https:\/\/abc\.supabase\.co\/rest\/v1\/reviews_public\?select=id,created_at,name,role,company,project,rating,body,linkedin&order=created_at\.desc&limit=50$/)
    expect(calls[0].url).not.toContain('approved')
    expect(calls[0].init.method).toBe('GET')
    const h = calls[0].init.headers as Record<string, string>
    expect(h.apikey).toBe('eyJ-anon-key')
    expect(h.Authorization).toBe('Bearer eyJ-anon-key')
    expect(headers(cfg).apikey).toBe('eyJ-anon-key')
  })
  it('GET: parses rows and drops junk', async () => {
    const row = { id: '1', created_at: '2026-01-02T00:00:00Z', name: 'A B', role: '', company: '', project: 'P', rating: 5, body: 'Good.', linkedin: null }
    const { f } = fake(200, [row, { rating: 99 }])
    expect(await fetchReviews(cfg, f)).toHaveLength(1)
  })
  it('GET: non-2xx rejects', async () => {
    await expect(fetchReviews(cfg, fake(500).f)).rejects.toThrow('500')
    await expect(fetchReviews(cfg, fake(401).f)).rejects.toThrow('401')
  })
  it('POST: url, headers, body, Prefer return=minimal', async () => {
    const { f, calls } = fake(201)
    const payload = toPayload(good)
    await submitReview(cfg, payload, f)
    expect(calls[0].url).toBe('https://abc.supabase.co/rest/v1/reviews')
    expect(calls[0].init.method).toBe('POST')
    const h = calls[0].init.headers as Record<string, string>
    expect(h).toMatchObject({ apikey: 'eyJ-anon-key', Authorization: 'Bearer eyJ-anon-key', 'Content-Type': 'application/json', Prefer: 'return=minimal' })
    expect(JSON.parse(calls[0].init.body as string)).toEqual(payload)
    expect(calls[0].init.body as string).not.toContain('approved')
  })
  it('POST: non-2xx rejects (e.g. flood guard)', async () => {
    await expect(submitReview(cfg, toPayload(good), fake(400).f)).rejects.toThrow('400')
  })
  it('times out and aborts a hanging request', async () => {
    let aborted = false
    const hang: FetchLike = (_u, init) =>
      new Promise((_res, rej) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true
          rej(new DOMException('aborted', 'AbortError'))
        })
      })
    await expect(fetchReviews(cfg, hang, 20)).rejects.toThrow('timeout')
    expect(aborted).toBe(true)
    await expect(submitReview(cfg, toPayload(good), hang, 20)).rejects.toThrow('timeout')
  })
  it('times out when the body stalls after the headers arrive', async () => {
    const stalled: FetchLike = async () => {
      const res = new Response('[]', { status: 200 })
      res.json = () => new Promise(() => {}) // never settles
      return res
    }
    await expect(fetchReviews(cfg, stalled, 20)).rejects.toThrow('timeout')
  })
  it('legacy JWT key: apikey and Authorization Bearer', () => {
    const jwt = { url: cfg.url, anonKey: 'eyJhbGciOi.payload.sig' }
    expect(headers(jwt)).toEqual({ apikey: jwt.anonKey, Authorization: `Bearer ${jwt.anonKey}` })
  })
  it('publishable key: apikey only, no Authorization (it is not a JWT)', async () => {
    const pub = { url: cfg.url, anonKey: 'sb_publishable_abc123' }
    expect(headers(pub)).toEqual({ apikey: pub.anonKey })
    const { f, calls } = fake(200, [])
    await fetchReviews(pub, f)
    const h = calls[0].init.headers as Record<string, string>
    expect(h.apikey).toBe(pub.anonKey)
    expect(h).not.toHaveProperty('Authorization')
    const post = fake(201)
    await submitReview(pub, toPayload(good), post.f)
    const ph = post.calls[0].init.headers as Record<string, string>
    expect(ph.apikey).toBe(pub.anonKey)
    expect(ph).not.toHaveProperty('Authorization')
    expect(ph.Prefer).toBe('return=minimal')
  })
  it('network errors propagate', async () => {
    const down: FetchLike = async () => {
      throw new TypeError('offline')
    }
    await expect(fetchReviews(cfg, down)).rejects.toThrow('offline')
  })
})
