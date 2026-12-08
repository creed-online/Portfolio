import { describe, expect, it, vi } from 'vitest'
import {
  buildCountUrl,
  counterUrl,
  endpoint,
  eventForClick,
  eventName,
  fakeCount,
  hasNotrack,
  parseCount,
  readerLabel,
  sanitizeSlug,
  skipReason,
  slugFromSearch,
  stripParams,
} from '../src/analytics/model'
import { mountReaderCount, startAnalytics, trackClicks, type Env } from '../src/analytics'

type TestEnv = Env & { sent: string[]; urls: string[]; flag: string | null; pending: (() => void)[] }
const env = (o: Partial<TestEnv> = {}): TestEnv => {
  const e: TestEnv = {
    hostname: 'varunkumarsaxena.tech',
    pathname: '/',
    search: '',
    hash: '',
    title: 'Varun',
    referrer: 'https://example.com/',
    width: 1440,
    webdriver: false,
    flag: null as string | null,
    pending: [] as (() => void)[],
    whenCounting(cb: () => void) {
      cb()
    },
    sent: [] as string[],
    urls: [] as string[],
    getFlag(): string | null {
      return e.flag
    },
    setFlag() {
      e.flag = 't'
    },
    send(u: string) {
      e.sent.push(u)
    },
    replaceUrl(u: string) {
      e.urls.push(u)
    },
    ...o,
  }
  return e
}

describe('endpoint and url building', () => {
  it('derives the endpoint, empty code is off', () => {
    expect(endpoint('varunnn')).toBe('https://varunnn.goatcounter.com')
    expect(endpoint('')).toBe('')
    expect(endpoint('a b/c')).toBe('')
    expect(buildCountUrl('', { path: '/' })).toBe('')
    expect(counterUrl('varunnn')).toBe('https://varunnn.goatcounter.com/counter/TOTAL.json')
    expect(counterUrl('')).toBe('')
  })
  it('uses the documented params', () => {
    const u = new URL(buildCountUrl('varunnn', { path: '/work/argoes/', title: 'A & B', referrer: 'https://x.dev/', width: 390, rnd: 'abc' }))
    expect(u.origin + u.pathname).toBe('https://varunnn.goatcounter.com/count')
    expect(Object.fromEntries(u.searchParams)).toEqual({ p: '/work/argoes/', t: 'A & B', r: 'https://x.dev/', s: '390', rnd: 'abc' })
  })
  it('sends a prospect as the campaign through q', () => {
    const u = new URL(buildCountUrl('varunnn', { path: '/', campaign: 'Acme-Rahul' }))
    expect(u.searchParams.get('q')).toBe('?utm_campaign=acme-rahul&ref=acme-rahul')
    expect(new URL(buildCountUrl('varunnn', { path: '/', campaign: 'bad slug!' })).searchParams.has('q')).toBe(false)
  })
  it('marks events with e=true', () => {
    const u = new URL(buildCountUrl('varunnn', { path: 'click-resume', event: true }))
    expect(u.searchParams.get('e')).toBe('true')
    expect(u.searchParams.get('p')).toBe('click-resume')
  })
  it('adds a fresh cache buster by default', () => {
    const a = new URL(buildCountUrl('varunnn', { path: '/' })).searchParams.get('rnd')
    expect(a).toBeTruthy()
  })
})

describe('slugs and query handling', () => {
  it('sanitises', () => {
    expect(sanitizeSlug('Acme-Rahul')).toBe('acme-rahul')
    expect(sanitizeSlug(' x1 ')).toBe('x1')
    expect(sanitizeSlug('a'.repeat(40))).toBe('a'.repeat(40))
    expect(sanitizeSlug('a'.repeat(41))).toBeNull()
    for (const bad of ['', 'a b', 'a_b', 'a/b', '<script>', 'ü', null, undefined]) expect(sanitizeSlug(bad)).toBeNull()
  })
  it('reads and strips ?r', () => {
    expect(slugFromSearch('?r=Acme&x=1')).toBe('acme')
    expect(slugFromSearch('?x=1')).toBeNull()
    expect(stripParams('?r=acme&x=1', ['r'])).toBe('?x=1')
    expect(stripParams('?r=acme', ['r'])).toBe('')
    expect(hasNotrack('?notrack')).toBe(true)
    expect(hasNotrack('?r=a')).toBe(false)
  })
})

describe('skip conditions', () => {
  const base = { hostname: 'varunkumarsaxena.tech', webdriver: false, skipFlag: null }
  it('counts a normal visit', () => expect(skipReason(base)).toBeNull())
  it.each([
    [{ hostname: 'localhost' }, 'localhost'],
    [{ hostname: '127.0.0.1' }, 'localhost'],
    [{ webdriver: true }, 'webdriver'],
    [{ skipFlag: 't' }, 'skipgc'],
  ])('skips %j', (o, why) => expect(skipReason({ ...base, ...o })).toBe(why))
  it('ignores other skipgc values', () => expect(skipReason({ ...base, skipFlag: 'f' })).toBeNull())
})

describe('startAnalytics', () => {
  it('sends one pageview with campaign and strips ?r', () => {
    const e = env({ search: '?r=Acme-Rahul&x=1', hash: '#work' })
    const a = startAnalytics(e, 'varunnn')
    expect(a.active).toBe(true)
    expect(e.sent).toHaveLength(1)
    expect(new URL(e.sent[0]).searchParams.get('q')).toContain('acme-rahul')
    expect(e.urls).toEqual(['/?x=1#work'])
  })
  it('sends nothing on localhost', () => {
    const e = env({ hostname: 'localhost' })
    expect(startAnalytics(e, 'varunnn').active).toBe(false)
    expect(env({ hostname: '127.0.0.1' }).sent).toEqual([])
    expect(e.sent).toEqual([])
  })
  it('sends nothing for bots, prerender, the skip flag or an empty code', () => {
    for (const o of [{ webdriver: true }, { flag: 't' }]) {
      const e = env(o)
      startAnalytics(e, 'varunnn')
      expect(e.sent).toEqual([])
    }
    const e = env()
    startAnalytics(e, '')
    expect(e.sent).toEqual([])
  })
  it('waits for a prerender or hidden tab to become active, then counts exactly once', () => {
    const e = env({
      whenCounting(cb) {
        e.pending.push(cb)
      },
    })
    startAnalytics(e, 'varunnn')
    expect(e.sent).toEqual([])
    expect(e.pending).toHaveLength(1)
    e.pending[0]()
    e.pending[0]() // a repeated activation must not count twice
    expect(e.sent).toHaveLength(1)
  })
  it('strips ?notrack and ?r together in one replaceUrl', () => {
    const e = env({ search: '?notrack&r=acme&x=1', hash: '#a' })
    startAnalytics(e, 'varunnn')
    expect(e.urls).toEqual(['/?x=1#a'])
    expect(e.flag).toBe('t')
  })
  it('?notrack sets the flag, strips itself and sends nothing', () => {
    const e = env({ search: '?notrack' })
    startAnalytics(e, 'varunnn')
    expect(e.flag).toBe('t')
    expect(e.sent).toEqual([])
    expect(e.urls).toEqual(['/'])
    const again = env({ flag: 't' })
    startAnalytics(again, 'varunnn')
    expect(again.sent).toEqual([])
  })
  it('events reuse the beacon', () => {
    const e = env()
    startAnalytics(e, 'varunnn').event('click-resume')
    expect(e.sent).toHaveLength(2)
    expect(new URL(e.sent[1]).searchParams.get('e')).toBe('true')
  })
})

describe('event names', () => {
  it('builds names', () => {
    expect(eventName('project', 'argoes')).toBe('click-project-argoes')
    expect(eventName('Fly Through')).toBe('click-fly-through')
    expect(eventName('project', 'A/B c')).toBe('click-project-a-b-c')
  })
  it('derives them from the clicked elements', () => {
    expect(eventForClick({ projectId: 'argoes', href: 'https://argoes.in' })).toBe('click-project-argoes')
    expect(eventForClick({ track: 'write-review' })).toBe('click-write-review')
    expect(eventForClick({ href: '/Resume.pdf' })).toBe('click-resume')
    expect(eventForClick({ href: '/Resume-upwork.pdf' })).toBe('click-resume')
    expect(eventForClick({ href: '#work' })).toBeNull()
    expect(eventForClick({})).toBeNull()
  })
})

describe('count parsing', () => {
  it('parses good values', () => {
    expect(parseCount({ count: '1,234' })).toEqual({ n: 1234, text: '1,234' })
    expect(parseCount({ count: '987', count_unique: '987' })).toEqual({ n: 987, text: '987' })
    expect(parseCount({ count: 12345 })?.text).toBe('12,345')
  })
  it('rejects junk', () => {
    for (const bad of [null, undefined, 5, 'x', [], {}, { count: '' }, { count: 'lots' }, { count: '1,23' }, { count: -4 }, { count: 1.5 }, { count: {} }, { count: '12abc' }])
      expect(parseCount(bad)).toBeNull()
  })
  it('hides counts below the minimum', () => {
    expect(readerLabel({ count: '49' }, 50)).toBeNull()
    expect(readerLabel({ count: 'junk' }, 50)).toBeNull()
    expect(readerLabel({ count: '50' }, 50)).toEqual({ text: '50 readers', label: '50 readers so far' })
    expect(readerLabel({ count: '1,234' }, 50)).toEqual({ text: '1,234 readers', label: '1,234 readers so far' })
    // always visible from the first reader, in the singular
    expect(readerLabel({ count: '1' }, 1)).toEqual({ text: '1 reader', label: '1 reader so far' })
    expect(readerLabel({ count: '0' }, 1)).toBeNull()
  })
  it('only honours fakecount on localhost', () => {
    expect(fakeCount('?fakecount=900', 'localhost')).toEqual({ count: '900' })
    expect(fakeCount('?fakecount=900', 'varunkumarsaxena.tech')).toBeUndefined()
  })
})

describe('mountReaderCount', () => {
  const fakeEl = () => {
    const text = { textContent: '' }
    const attrs: Record<string, string> = {}
    const el = {
      hidden: true,
      querySelector: () => text,
      setAttribute: (k: string, v: string) => (attrs[k] = v),
    }
    return { el: el as unknown as HTMLElement, text, attrs, raw: el }
  }
  it('shows the count when it reaches the minimum', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ count: '1,234' }) })))
    const f = fakeEl()
    await mountReaderCount(f.el, env(), 'varunnn', 50)
    expect(f.text.textContent).toBe('1,234 readers')
    expect(f.attrs['aria-label']).toBe('1,234 readers so far')
    expect(f.raw.hidden).toBe(false)
    vi.unstubAllGlobals()
  })
  it('stays hidden below the minimum, on failure, on a bad status, and on localhost', async () => {
    const cases: [unknown, Partial<TestEnv>][] = [
      [async () => ({ ok: true, json: async () => ({ count: '3' }) }), {}],
      [async () => { throw new Error('offline') }, {}],
      [async () => ({ ok: false, json: async () => ({ count: '999' }) }), {}],
      [async () => ({ ok: true, json: async () => { throw new Error('not json') } }), {}],
      [async () => ({ ok: true, json: async () => ({ count: '999' }) }), { hostname: 'localhost' }],
    ]
    for (const [impl, o] of cases) {
      const spy = vi.fn(impl as () => Promise<unknown>)
      vi.stubGlobal('fetch', spy)
      const f = fakeEl()
      await mountReaderCount(f.el, env(o), 'varunnn', 50)
      expect(f.raw.hidden).toBe(true)
      if (o.hostname) expect(spy).not.toHaveBeenCalled()
    }
    vi.unstubAllGlobals()
  })
  it('does nothing with an empty code', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    await mountReaderCount(fakeEl().el, env(), '', 50)
    expect(spy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

describe('trackClicks', () => {
  type Handler = (e: unknown) => void
  const fakeDoc = () => {
    const handlers: Handler[] = []
    const doc = { addEventListener: (_t: string, h: Handler) => handlers.push(h) }
    return { doc: doc as unknown as Document, handlers }
  }
  // Minimal stand-in for Element (instanceof Element is stubbed below).
  class FakeEl {
    found: Record<string, { attr?: string; data?: string } | null>
    constructor(found: Record<string, { attr?: string; data?: string } | null>) {
      this.found = found
    }
    closest(sel: string) {
      const hit = this.found[sel]
      if (!hit) return null
      return { getAttribute: () => hit.attr ?? null, dataset: { projectId: hit.data } }
    }
  }
  const click = (h: Handler, found: ConstructorParameters<typeof FakeEl>[0]) => h({ target: new FakeEl(found) })
  const active = (sent: string[]) => ({ active: true, event: (n: string) => void sent.push(n) })

  it('adds no listener in inactive mode', () => {
    vi.stubGlobal('Element', FakeEl)
    const { doc, handlers } = fakeDoc()
    trackClicks(doc, { active: false, event() {} })
    expect(handlers).toHaveLength(0)
    vi.unstubAllGlobals()
  })
  it('names clicks, data-track first, then project id, then the resume href', () => {
    vi.stubGlobal('Element', FakeEl)
    const sent: string[] = []
    const { doc, handlers } = fakeDoc()
    trackClicks(doc, active(sent))
    expect(handlers).toHaveLength(1)
    const h = handlers[0]
    click(h, { '[data-track]': { attr: 'write-review' }, '[data-project-id]': { data: 'argoes' }, a: { attr: '/Resume.pdf' } })
    click(h, { '[data-project-id]': { data: 'argoes' }, a: { attr: '/Resume.pdf' } })
    click(h, { a: { attr: '/Resume.pdf' } })
    click(h, { a: { attr: '#work' } }) // not tracked
    click(h, {}) // not inside anything
    h({ target: {} }) // not an Element
    expect(sent).toEqual(['click-write-review', 'click-project-argoes', 'click-resume'])
    vi.unstubAllGlobals()
  })
})
