/**
 * GoatCounter beacon and reader count. No dependency and no count.js: one GET per page load to
 * the documented /count endpoint (see model.ts). Cookie-free, so no consent banner.
 * Everything the browser provides arrives through `Env`, so Node tests can run it with fakes.
 */
import { COUNTER_MIN, GOATCOUNTER } from '../config'
import {
  buildCountUrl,
  counterUrl,
  eventForClick,
  fakeCount,
  hasNotrack,
  readerLabel,
  skipReason,
  slugFromSearch,
  stripParams,
} from './model'

export interface Env {
  hostname: string
  pathname: string
  search: string
  hash: string
  title: string
  referrer: string
  width: number
  webdriver: boolean
  prerender: boolean
  getFlag(): string | null
  setFlag(): void
  /** Fires a GET at the url (sendBeacon, else an Image). */
  send(url: string): void
  replaceUrl(url: string): void
}

export function browserEnv(): Env {
  const store = (): Storage | null => {
    try {
      return window.localStorage
    } catch {
      return null
    }
  }
  return {
    hostname: location.hostname,
    pathname: location.pathname,
    search: location.search,
    hash: location.hash,
    title: document.title,
    referrer: document.referrer,
    width: window.screen?.width ?? window.innerWidth,
    webdriver: navigator.webdriver === true,
    prerender: (document as Document & { prerendering?: boolean }).prerendering === true || (document.visibilityState as string) === 'prerender',
    getFlag: () => store()?.getItem('skipgc') ?? null,
    setFlag: () => store()?.setItem('skipgc', 't'),
    send(url) {
      if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(url)) return
      new Image().src = url
    },
    replaceUrl: (url) => history.replaceState(history.state, '', url),
  }
}

export interface Analytics {
  /** Sends a named event (e=true). No-op when counting is off. */
  event(name: string): void
  readonly active: boolean
}

/**
 * Handles `?notrack` and `?r=<slug>`, then sends one pageview unless this visit must not count.
 * Returns the handle used by the click tracker.
 */
export function startAnalytics(env: Env = browserEnv(), code: string = GOATCOUNTER): Analytics {
  const off: Analytics = { event() {}, active: false }
  if (hasNotrack(env.search)) {
    env.setFlag()
    env.replaceUrl(env.pathname + stripParams(env.search, ['notrack']) + env.hash)
    return off
  }
  const slug = slugFromSearch(env.search)
  // Strip ?r= so a copied link does not keep attributing visits to the prospect.
  if (env.search && new URLSearchParams(env.search).has('r')) env.replaceUrl(env.pathname + stripParams(env.search, ['r']) + env.hash)
  const reason = skipReason({ hostname: env.hostname, webdriver: env.webdriver, prerender: env.prerender, skipFlag: env.getFlag() })
  if (reason || !buildCountUrl(code, { path: '/' })) return off
  env.send(buildCountUrl(code, { path: env.pathname, title: env.title, referrer: env.referrer, width: env.width, campaign: slug }))
  return {
    active: true,
    event: (name) => env.send(buildCountUrl(code, { path: name, title: env.title, event: true, width: env.width })),
  }
}

/** One delegated click listener on the document; names come from model.eventForClick. */
export function trackClicks(doc: Document, a: Analytics): void {
  if (!a.active) return
  doc.addEventListener(
    'click',
    (e) => {
      const t = e.target
      if (!(t instanceof Element)) return
      const name = eventForClick({
        track: t.closest('[data-track]')?.getAttribute('data-track'),
        projectId: t.closest<HTMLElement>('[data-project-id]')?.dataset.projectId,
        href: t.closest('a')?.getAttribute('href'),
      })
      if (name) a.event(name)
    },
    { capture: true, passive: true },
  )
}

/**
 * Shows "1,234 readers" in the masthead once the count is known and at least `min`.
 * Any failure leaves the element hidden. The element takes no space until then.
 */
export async function mountReaderCount(el: HTMLElement, env: Env = browserEnv(), code: string = GOATCOUNTER, min: number = COUNTER_MIN): Promise<void> {
  const fake = fakeCount(env.search, env.hostname)
  let data: unknown = fake
  if (fake === undefined) {
    const url = counterUrl(code)
    if (!url || skipReason({ hostname: env.hostname, webdriver: false, prerender: false, skipFlag: null })) return
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 5000)
    try {
      const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', headers: { Accept: 'application/json' } })
      if (!res.ok) return
      data = await res.json()
    } catch {
      return
    } finally {
      clearTimeout(timer)
    }
  }
  const r = readerLabel(data, min)
  if (!r) return
  const text = el.querySelector<HTMLElement>('[data-reader-text]')
  if (!text) return
  text.textContent = r.text
  el.setAttribute('aria-label', r.label)
  el.hidden = false
}
