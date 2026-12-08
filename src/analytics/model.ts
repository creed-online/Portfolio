/**
 * Pure helpers for the GoatCounter beacon (no DOM, no network). index.ts does the I/O.
 *
 * GoatCounter's documented /count endpoint (GET, answers with a 1x1 GIF):
 *   https://www.goatcounter.com/help/pixel  and  https://www.goatcounter.com/help/countjs-host
 *   p = path or event name, t = title, r = referrer, e = event (boolean), q = query parameters
 *   (used to find campaigns), s = screen size as "width,height,scale", rnd = cache buster.
 * Campaigns: https://www.goatcounter.com/help/campaigns (utm_campaign / campaign, optional ref / utm_source).
 * Visitor counter JSON: https://www.goatcounter.com/help/visitor-counter ({"count":"1,234",...}).
 *
 * GoatCounter sets no cookies and keeps no personal data, so no consent banner is needed.
 */

/** Site code for a GoatCounter endpoint; empty means analytics is off. */
export function isEnabled(code: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/i.test(code.trim())
}

/** `https://CODE.goatcounter.com`, or '' when the code is empty or malformed. */
export function endpoint(code: string): string {
  return isEnabled(code) ? `https://${code.trim().toLowerCase()}.goatcounter.com` : ''
}

/** A prospect slug from `?r=`: lowercase letters, digits and dashes, at most 40 characters. Null when invalid. */
export function sanitizeSlug(raw: string | null | undefined): string | null {
  if (!raw) return null
  const s = raw.trim().toLowerCase()
  return /^[a-z0-9-]{1,40}$/.test(s) ? s : null
}

/** The slug in a location.search string, if valid. */
export function slugFromSearch(search: string): string | null {
  return sanitizeSlug(new URLSearchParams(search).get('r'))
}

/** True when the query string has the `notrack` flag (any value). */
export function hasNotrack(search: string): boolean {
  return new URLSearchParams(search).has('notrack')
}

/** The search string without the given keys (keeps the others and their order). '' or '?a=b'. */
export function stripParams(search: string, keys: readonly string[]): string {
  const p = new URLSearchParams(search)
  for (const k of keys) p.delete(k)
  const s = p.toString()
  return s ? `?${s}` : ''
}

export interface SkipEnv {
  hostname: string
  webdriver: boolean
  prerender: boolean
  /** localStorage['skipgc'] */
  skipFlag: string | null
}

/** Why this visit must not be counted, or null when it should be. */
export function skipReason(e: SkipEnv): string | null {
  if (e.hostname === 'localhost' || e.hostname === '127.0.0.1' || e.hostname === '[::1]') return 'localhost'
  if (e.webdriver) return 'webdriver'
  if (e.prerender) return 'prerender'
  if (e.skipFlag === 't') return 'skipgc'
  return null
}

export interface CountParams {
  path: string
  title?: string
  referrer?: string
  /** Screen width in CSS pixels. */
  width?: number
  /** Prospect slug; sent as the campaign through `q`. */
  campaign?: string | null
  /** An event name goes in `p` and sets e=true. */
  event?: boolean
  rnd?: string
}

/** The full GET url for one pageview or event. Empty when analytics is off. */
export function buildCountUrl(code: string, c: CountParams): string {
  const base = endpoint(code)
  if (!base) return ''
  const p = new URLSearchParams()
  p.set('p', c.path)
  if (c.event) p.set('e', 'true')
  if (c.title) p.set('t', c.title)
  if (c.referrer) p.set('r', c.referrer)
  if (c.width && c.width > 0) p.set('s', String(Math.round(c.width)))
  if (c.campaign) {
    const slug = sanitizeSlug(c.campaign)
    if (slug) p.set('q', `?utm_campaign=${slug}&ref=${slug}`)
  }
  p.set('rnd', c.rnd ?? Math.random().toString(36).slice(2, 10))
  return `${base}/count?${p.toString()}`
}

/** `https://CODE.goatcounter.com/counter/TOTAL.json`, or '' when off. */
export function counterUrl(code: string): string {
  const base = endpoint(code)
  return base ? `${base}/counter/TOTAL.json` : ''
}

/** Event name for a click: `click-<kind>` or `click-<kind>-<id>`, lowercase, safe characters only. */
export function eventName(kind: string, id?: string | null): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  const k = clean(kind)
  const i = id ? clean(id) : ''
  return i ? `click-${k}-${i}` : `click-${k}`
}

export interface ClickInfo {
  /** Value of the nearest data-track attribute. */
  track?: string | null
  /** Value of the nearest data-project-id attribute (work rows). */
  projectId?: string | null
  /** href of the nearest link. */
  href?: string | null
}

/** Event name for a click on the elements described, or null when it is not tracked. */
export function eventForClick(c: ClickInfo): string | null {
  if (c.track) return eventName(c.track)
  if (c.projectId) return eventName('project', c.projectId)
  if (c.href && /(^|\/)resume[^/]*\.pdf(\?|#|$)/i.test(c.href)) return eventName('resume')
  return null
}

/** Parses the counter JSON defensively. Returns the number and its text ("1,234"), or null when unusable. */
export function parseCount(data: unknown): { n: number; text: string } | null {
  if (!data || typeof data !== 'object') return null
  const raw = (data as Record<string, unknown>).count
  let n: number
  if (typeof raw === 'number') n = raw
  else if (typeof raw === 'string' && /^\d{1,3}([,. \u00a0\u202f]\d{3})*$|^\d+$/.test(raw.trim())) n = Number(raw.replace(/\D/g, ''))
  else return null
  if (!Number.isFinite(n) || n < 0 || n > 1e12 || !Number.isInteger(n)) return null
  return { n, text: n.toLocaleString('en-US') }
}

/** The text to show for a count, or null while it is below the minimum (a tiny number reads as weak proof). */
export function readerLabel(data: unknown, min: number): { text: string; label: string } | null {
  const c = parseCount(data)
  if (!c || c.n < min) return null
  return { text: `${c.text} readers`, label: `${c.text} readers so far` }
}

/** On localhost only: `?fakecount=1234` stands in for the network, so the masthead can be checked offline. */
export function fakeCount(search: string, hostname: string): unknown {
  if (hostname !== 'localhost' && hostname !== '127.0.0.1') return undefined
  const v = new URLSearchParams(search).get('fakecount')
  return v === null ? undefined : { count: v }
}
