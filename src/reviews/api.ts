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
  return { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, ...extra }
}

export function listUrl(cfg: ReviewsConfig, limit = 50): string {
  return `${cfg.url}/rest/v1/${VIEW}?select=${REVIEW_COLUMNS}&order=created_at.desc&limit=${limit}`
}

async function withTimeout(f: FetchLike, url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), ms)
  try {
    return await f(url, { ...init, signal: ctl.signal })
  } catch (err) {
    if (ctl.signal.aborted) throw new Error('timeout')
    throw err
  } finally {
    clearTimeout(timer)
  }
}

/** Approved reviews, newest first, at most 50. Throws on a network error, timeout or non-2xx. */
export async function fetchReviews(cfg: ReviewsConfig, f: FetchLike = fetch, ms = TIMEOUT_MS): Promise<Review[]> {
  const res = await withTimeout(f, listUrl(cfg), { method: 'GET', headers: headers(cfg, { Accept: 'application/json' }) }, ms)
  if (!res.ok) throw new Error(`reviews ${res.status}`)
  return parseRows(await res.json(), 50)
}

/** Send one report. It lands unapproved. Throws on a network error, timeout or non-2xx. */
export async function submitReview(cfg: ReviewsConfig, payload: ReviewPayload, f: FetchLike = fetch, ms = TIMEOUT_MS): Promise<void> {
  const res = await withTimeout(
    f,
    `${cfg.url}/rest/v1/${TABLE}`,
    { method: 'POST', headers: headers(cfg, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(payload) },
    ms,
  )
  if (!res.ok) throw new Error(`submit ${res.status}`)
}
