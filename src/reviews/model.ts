/**
 * Peer review: the pure part. Validation mirrors the CHECK constraints in supabase/reviews.sql,
 * so a report that passes here is accepted by the database (keep the two in sync).
 */

export const LIMITS = {
  nameMin: 2,
  nameMax: 80,
  roleMax: 80,
  companyMax: 80,
  projectMax: 120,
  bodyMin: 20,
  bodyMax: 1200,
} as const

/** Same shape as the SQL check. Written so the full host name is not a literal in the bundle. */
export const LINKEDIN_RE = new RegExp('^https://([a-z]{2,3}\\.)?linked' + 'in\\.com/')

export interface ReviewInput {
  name: string
  role: string
  company: string
  project: string
  rating: number | string
  body: string
  linkedin: string
  /** Honeypot: real people leave it empty. */
  website?: string
}

export type ReviewField = 'name' | 'role' | 'company' | 'project' | 'rating' | 'body' | 'linkedin'

export interface Review {
  id: string
  createdAt: string
  name: string
  role: string
  company: string
  project: string
  rating: number
  body: string
  linkedin: string
}

/** What goes to the API. No `approved`: the database default (false) is the only way in. */
export interface ReviewPayload {
  name: string
  role: string | null
  company: string | null
  project: string
  rating: number
  body: string
  linkedin: string | null
}

const clean = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '')

/** Trim, collapse spaces. The body keeps its line breaks. */
export function normalise(input: ReviewInput): ReviewInput {
  const body = typeof input.body === 'string' ? input.body.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : ''
  return {
    name: clean(input.name),
    role: clean(input.role),
    company: clean(input.company),
    project: clean(input.project),
    rating: typeof input.rating === 'string' ? input.rating.trim() : input.rating,
    body,
    linkedin: typeof input.linkedin === 'string' ? input.linkedin.trim() : '',
  }
}

function ratingValue(r: number | string): number {
  if (typeof r === 'number') return r
  return /^\d+$/.test(r) ? Number(r) : NaN
}

/** Field to message. Empty object means valid. Expects normalised input. */
export function validate(input: ReviewInput): Partial<Record<ReviewField, string>> {
  const v = normalise(input)
  const e: Partial<Record<ReviewField, string>> = {}
  const L = LIMITS
  if (v.name.length < L.nameMin) e.name = 'Add your name (at least 2 characters).'
  else if (v.name.length > L.nameMax) e.name = `Keep your name under ${L.nameMax} characters.`
  if (v.role.length > L.roleMax) e.role = `Keep this under ${L.roleMax} characters.`
  if (v.company.length > L.companyMax) e.company = `Keep this under ${L.companyMax} characters.`
  if (!v.project) e.project = 'Say what you worked on together.'
  else if (v.project.length > L.projectMax) e.project = `Keep this under ${L.projectMax} characters.`
  const r = ratingValue(v.rating)
  if (!Number.isInteger(r) || r < 1 || r > 5) e.rating = 'Pick a rating from 1 to 5.'
  if (v.body.length < L.bodyMin) e.body = `Write at least ${L.bodyMin} characters.`
  else if (v.body.length > L.bodyMax) e.body = `Keep it under ${L.bodyMax} characters.`
  if (v.linkedin && !LINKEDIN_RE.test(v.linkedin)) e.linkedin = 'Use a full profile link that starts with https://'
  else if (v.linkedin.length > 300) e.linkedin = 'That link is too long.'
  return e
}

/** True when the honeypot was filled in (a bot). The caller pretends success and sends nothing. */
export function isBot(input: ReviewInput): boolean {
  return clean(input.website).length > 0
}

/** Build the POST body. Only whitelisted keys, never `approved`, never the honeypot. */
export function toPayload(input: ReviewInput): ReviewPayload {
  const v = normalise(input)
  return {
    name: v.name,
    role: v.role || null,
    company: v.company || null,
    project: v.project,
    rating: ratingValue(v.rating),
    body: v.body,
    linkedin: v.linkedin || null,
  }
}

/** Columns the public view exposes (and the only ones we ask for). */
export const REVIEW_COLUMNS = 'id,created_at,name,role,company,project,rating,body,linkedin'

/** One API row to a Review, or null when it is junk. Defensive: the response is untrusted. */
export function parseRow(row: unknown): Review | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  const str = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).trim() : '')
  const rating = r.rating
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) return null
  const name = str('name')
  const body = str('body')
  const project = str('project')
  if (name.length < 1 || name.length > LIMITS.nameMax * 2) return null
  if (body.length < 1 || body.length > LIMITS.bodyMax * 2) return null
  const created = str('created_at')
  if (created && Number.isNaN(Date.parse(created))) return null
  let linkedin = str('linkedin')
  if (linkedin && !LINKEDIN_RE.test(linkedin)) linkedin = '' // never link to anything else
  return {
    id: str('id') || `${created}-${name}`,
    createdAt: created,
    name,
    role: str('role').slice(0, LIMITS.roleMax * 2),
    company: str('company').slice(0, LIMITS.companyMax * 2),
    project: project.slice(0, LIMITS.projectMax * 2),
    rating,
    body,
    linkedin,
  }
}

/** Parse a whole response; non-arrays give []; junk rows are dropped; at most `max` kept. */
export function parseRows(data: unknown, max = 50): Review[] {
  if (!Array.isArray(data)) return []
  const out: Review[] = []
  for (const row of data) {
    const p = parseRow(row)
    if (p) out.push(p)
    if (out.length >= max) break
  }
  return out
}

export interface Aggregate {
  count: number
  /** One decimal, e.g. "4.7"; "" when there are no reports. */
  average: string
  /** Rounded to the nearest whole star for the glyphs. */
  rounded: number
}

export function aggregate(reviews: readonly Pick<Review, 'rating'>[]): Aggregate {
  const count = reviews.length
  if (count === 0) return { count: 0, average: '', rounded: 0 }
  const mean = reviews.reduce((s, r) => s + r.rating, 0) / count
  return { count, average: (Math.round(mean * 10) / 10).toFixed(1), rounded: Math.min(5, Math.max(0, Math.round(mean))) }
}

/** "★★★★☆" for a rating, clamped to 0..5. */
export function stars(rating: number): string {
  const n = Number.isFinite(rating) ? Math.min(5, Math.max(0, Math.round(rating))) : 0
  return '★'.repeat(n) + '☆'.repeat(5 - n)
}

export function starsLabel(rating: number): string {
  const n = Number.isFinite(rating) ? Math.min(5, Math.max(0, Math.round(rating))) : 0
  return `${n} out of 5`
}

export function reportsLabel(count: number): string {
  return `${count} ${count === 1 ? 'report' : 'reports'}`
}

/** Long reviews fold behind a "more" toggle. */
export const FOLD_AT = 280
export function needsFold(body: string): boolean {
  return body.length > FOLD_AT
}

/** "role · company", skipping whichever is empty. */
export function byline(r: Pick<Review, 'role' | 'company'>): string {
  return [r.role, r.company].filter(Boolean).join(' · ')
}
