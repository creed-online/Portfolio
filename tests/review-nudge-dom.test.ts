// Runs the real mountNudge against a tiny hand-made stub of the page (the project has no DOM test env).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NUDGE_DELAY_MS, NUDGE_KEY, escapeDismisses, mountNudge } from '../src/reviews/nudge'

type Listener = (e: { key?: string; defaultPrevented?: boolean }) => void

class FakeEl {
  children: FakeEl[] = []
  parent: FakeEl | null = null
  attrs: Record<string, string> = {}
  className = ''
  textContent = ''
  type = ''
  listeners: Record<string, Listener[]> = {}
  classList = {
    set: new Set<string>(),
    add: (c: string) => void this.classList.set.add(c),
    remove: (c: string) => void this.classList.set.delete(c),
  }
  append(...els: FakeEl[]) {
    for (const e of els) {
      e.parent = this
      this.children.push(e)
    }
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this)
    this.parent = null
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = v
  }
  addEventListener(t: string, fn: Listener) {
    ;(this.listeners[t] ??= []).push(fn)
  }
  click() {
    for (const fn of this.listeners.click ?? []) fn({})
  }
  contains(n: unknown): boolean {
    return n === this || this.children.some((c) => c.contains(n))
  }
  find(cls: string): FakeEl | undefined {
    if (this.className === cls) return this
    for (const c of this.children) {
      const f = c.find(cls)
      if (f) return f
    }
  }
}

let body: FakeEl
let docListeners: Record<string, Listener[]>
let doc: { hidden: boolean; activeElement: unknown; body: FakeEl }

function memoryStorage() {
  const m = new Map<string, string>()
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}
const brokenStorage = {
  getItem: (): string | null => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
}

const fire = (t: string, e: { key?: string; defaultPrevented?: boolean } = {}) => {
  for (const fn of [...(docListeners[t] ?? [])]) fn(e)
}
const card = () => body.find('nudge')

beforeEach(() => {
  vi.useFakeTimers()
  body = new FakeEl()
  docListeners = {}
  doc = { hidden: false, activeElement: null, body }
  Object.assign(doc, {
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => new FakeEl(),
    addEventListener: (t: string, fn: Listener) => void (docListeners[t] ??= []).push(fn),
    removeEventListener: (t: string, fn: Listener) => void (docListeners[t] = (docListeners[t] ?? []).filter((f) => f !== fn)),
  })
  doc.activeElement = body
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => setTimeout(fn, 0))
  vi.stubGlobal('matchMedia', () => ({ matches: true })) // reduced motion: cards are removed at once
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const opts = (storage: unknown, onWrite = () => {}) => ({
  upwork: false,
  configured: true,
  sentKey: 'sent',
  onWrite,
  storage: storage as Storage,
})

describe('review nudge, running', () => {
  it('appears after 10 s, not before, and remembers it was shown', () => {
    const s = memoryStorage()
    mountNudge(opts(s))
    vi.advanceTimersByTime(NUDGE_DELAY_MS - 1)
    expect(card()).toBeUndefined()
    vi.advanceTimersByTime(1)
    expect(card()).toBeDefined()
    expect(s.m.has(NUDGE_KEY)).toBe(true)
  })

  it('"Write a review" closes it and hands over to the reviews section', () => {
    const onWrite = vi.fn()
    mountNudge(opts(memoryStorage(), onWrite))
    vi.advanceTimersByTime(NUDGE_DELAY_MS)
    card()!.find('nudge__write')!.click()
    expect(onWrite).toHaveBeenCalledOnce()
    expect(card()).toBeUndefined()
  })

  it('does not count down in a background tab', () => {
    doc.hidden = true
    mountNudge(opts(memoryStorage()))
    vi.advanceTimersByTime(NUDGE_DELAY_MS * 3)
    expect(card()).toBeUndefined()
    doc.hidden = false
    fire('visibilitychange')
    vi.advanceTimersByTime(NUDGE_DELAY_MS)
    expect(card()).toBeDefined()
  })

  it('never comes back in the same page view, even when storage is blocked', () => {
    mountNudge(opts(brokenStorage))
    vi.advanceTimersByTime(NUDGE_DELAY_MS)
    card()!.find('nudge__later')!.click()
    expect(card()).toBeUndefined()
    for (const hidden of [true, false, true, false]) {
      doc.hidden = hidden
      fire('visibilitychange')
      vi.advanceTimersByTime(NUDGE_DELAY_MS * 2)
    }
    expect(card()).toBeUndefined()
  })

  it('an Escape already handled elsewhere (fly-through, panel, search) leaves the card alone', () => {
    const s = memoryStorage()
    mountNudge(opts(s))
    vi.advanceTimersByTime(NUDGE_DELAY_MS)
    fire('keydown', { key: 'Escape', defaultPrevented: true })
    expect(card()).toBeDefined()
    doc.activeElement = new FakeEl() // focus in, say, the figure search
    fire('keydown', { key: 'Escape' })
    expect(card()).toBeDefined()
    doc.activeElement = body
    fire('keydown', { key: 'Escape' })
    expect(card()).toBeUndefined()
  })

  it('stays away after a review was sent from this browser', () => {
    const s = memoryStorage()
    s.m.set('sent', '1')
    mountNudge(opts(s))
    vi.advanceTimersByTime(NUDGE_DELAY_MS * 2)
    expect(card()).toBeUndefined()
  })
})

describe('escapeDismisses', () => {
  it('only an unhandled Escape with focus in the card or nowhere', () => {
    expect(escapeDismisses('Escape', false, true, false)).toBe(true)
    expect(escapeDismisses('Escape', false, false, true)).toBe(true)
    expect(escapeDismisses('Escape', true, true, false)).toBe(false)
    expect(escapeDismisses('Escape', false, false, false)).toBe(false)
    expect(escapeDismisses('Enter', false, true, true)).toBe(false)
  })
})
