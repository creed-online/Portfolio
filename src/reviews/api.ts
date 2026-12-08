/** Supabase REST calls for the Peer review section. Plain fetch, no SDK; fetch is injected for tests. */
import { parseRows, REVIEW_COLUMNS, type Review, type ReviewPayload } from './model'

export interface ReviewsConfig {
  url: string
  anonKey: string
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export const TIMEOUT_MS = 10_000
/** Public view (supabase/reviews.sql): approved rows only, no `approved` column. */
export const VIEW = 'reviews_public'
export const TABLE = 'reviews'

/** The config, or null when either value is missing (the section then says "Reviews open soon"). */
export function readConfig(env: { VITE_SUPABASE_URL?: unknown; VITE_SUPABASE_ANON_KEY?: unknown }): ReviewsConfig | null {
  const url = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '') : ''
  const anonKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : ''
  if (!url || !anonKey || !/^https?:\/\//.test(url)) return null
  return { url, anonKey }
}

export function headers(cfg: ReviewsConfig, extra: Record<string, string> = {}): Record<string, string> {
  // The apikey header is always sent. Only a legacy JWT key (eyJ...) also goes in Authorization;
  // the newer sb_publishable_ keys are not JWTs and must not be sent as a Bearer token.
  const auth: Record<string, string> = cfg.anonKey.startsWith('eyJ') ? { Authorization: `Bearer ${cfg.anonKey}` } : {}
  return { apikey: cfg.anonKey, ...auth, ...extra }
}

export function listUrl(cfg: ReviewsConfig, limit = 50): string {
  return `${cfg.url}/rest/v1/${VIEW}?select=${REVIEW_COLUMNS}&order=created_at.desc&limit=${limit}`
}

/**
 * One timed request. The timer covers the whole exchange, including reading the body, so a server
 * that sends headers and then stalls cannot hang the section.
 */
async function timed<T>(f: FetchLike, url: string, init: RequestInit, ms: number, read: (res: Response) => Promise<T>): Promise<T> {
  const ctl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort()
      reject(new Error('timeout'))
    }, ms)
  })
  try {
    return await Promise.race([f(url, { ...init, signal: ctl.signal }).then(read), expired])
  } catch (err) {
    if (ctl.signal.aborted) throw new Error('timeout')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/** Approved reviews, newest first, at most 50. Throws on a network error, timeout or non-2xx. */
export async function fetchReviews(cfg: ReviewsConfig, f: FetchLike = fetch, ms = TIMEOUT_MS): Promise<Review[]> {
  const data = await timed(f, listUrl(cfg), { method: 'GET', headers: headers(cfg, { Accept: 'application/json' }) }, ms, async (res) => {
    if (!res.ok) throw new Error(`reviews ${res.status}`)
    return (await res.json()) as unknown
  })
  return parseRows(data, 50)
}

/** Send one report. It lands unapproved. Throws on a network error, timeout or non-2xx. */
export async function submitReview(cfg: ReviewsConfig, payload: ReviewPayload, f: FetchLike = fetch, ms = TIMEOUT_MS): Promise<void> {
  await timed(
    f,
    `${cfg.url}/rest/v1/${TABLE}`,
    { method: 'POST', headers: headers(cfg, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(payload) },
    ms,
    async (res) => {
      if (!res.ok) throw new Error(`submit ${res.status}`)
    },
  )
}
