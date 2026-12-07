/**
 * "You, embedded": the pure core of Fig. 1b. No DOM and no model here; the embedder is injected.
 *
 * Flow: embed the visitor's sentence -> cosine top-k against the stored vectors -> place a "you"
 * dot at a similarity-weighted average of the nearest items' positions. UMAP cannot transform a
 * new point into an existing layout (it has no out-of-sample map we ship), so the dot is an
 * honest approximation: "somewhere near its neighbours", not a real UMAP coordinate.
 * When the model cannot load, a keyword-overlap score stands in and the UI says "approximate".
 */
import { cosine } from '../data/vectors'
import { tokenize } from '../latent/search'

export const TOP_K = 3
export const EVENT_EMBED = 'visit:embed'
export const EVENT_FOCUS = 'visit:focus'
export const EVENT_UNEMBED = 'visit:unembed'
export const MODEL_ID = 'Xenova/all-MiniLM-L6-v2'
/** Honest loading line: ~23 MB of quantized weights plus the ONNX runtime (jsDelivr), fetched once and cached by the browser. */
export const LOADING_TEXT = 'loading model · ~23 MB + runtime · once'
/** Give up waiting for the model after this long and use the keyword fallback (the load keeps going). */
export const LOAD_TIMEOUT_MS = 18_000
export const MIN_QUERY_CHARS = 3

export interface YouItem {
  id: string
  title: string
  summary: string
  description?: string
  tags: readonly string[]
  embedding: readonly number[]
  position: readonly number[]
}

export interface Nearest {
  id: string
  title: string
  score: number
}

export interface YouResult {
  query: string
  /** Best first, up to TOP_K. */
  nearest: Nearest[]
  /** Indices into the item list, same order as `nearest`. */
  indices: number[]
  /** Where the dot goes (same space as the item positions). */
  position: [number, number, number]
  /** True when the keyword fallback was used instead of the model. */
  approximate: boolean
}

/** Embeds one sentence into an L2-normalised vector (mean pooling), like the stored data. */
export type Embedder = (text: string) => Promise<ArrayLike<number>>

export interface Ranked {
  index: number
  score: number
}

/** The `k` items whose vectors are most similar to `query`, best first; ties keep input order. */
export function topK(query: ArrayLike<number>, items: readonly { embedding: readonly number[] }[], k = TOP_K): Ranked[] {
  const q = Array.from(query)
  return rankScores(
    items.map((it) => cosine(q, it.embedding)),
    k,
  )
}

/** Indices of the `k` highest scores, best first, ties in input order. */
export function rankScores(scores: readonly number[], k = TOP_K): Ranked[] {
  return scores
    .map((score, index) => ({ index, score }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, Math.max(0, k))
}

/**
 * Similarity-weighted average of the nearest items' positions. Weights are score squared
 * (clamped at 0) so a clearly nearest item pulls harder; all-zero scores fall back to a plain mean.
 */
export function weightedPosition(
  picks: readonly { score: number; position: readonly number[] }[],
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  out[0] = out[1] = out[2] = 0
  if (picks.length === 0) return out
  let total = 0
  const w = picks.map((p) => {
    const s = Math.max(0, p.score)
    return s * s
  })
  for (const x of w) total += x
  picks.forEach((p, i) => {
    const wi = total > 0 ? w[i] / total : 1 / picks.length
    out[0] += (p.position[0] ?? 0) * wi
    out[1] += (p.position[1] ?? 0) * wi
    out[2] += (p.position[2] ?? 0) * wi
  })
  return out
}

const STOP = new Set([
  'a', 'an', 'and', 'the', 'of', 'for', 'to', 'with', 'in', 'on', 'or', 'my', 'i', 'am', 'is', 'are', 'be', 'it', 'that',
  'this', 'we', 'you', 'me', 'at', 'as', 'by', 'from', 'about', 'want', 'need', 'looking', 'like', 'have', 'has',
])

/**
 * Keyword fallback, 0..1 per item: each query word counts by the best field it hits
 * (title 3, tag 2, summary or description 1), as a fraction of the most it could have scored.
 */
export function keywordScores(query: string, items: readonly Pick<YouItem, 'title' | 'summary' | 'description' | 'tags'>[]): number[] {
  const all = tokenize(query)
  const meaningful = all.filter((t) => !STOP.has(t))
  const words = [...new Set(meaningful.length > 0 ? meaningful : all)]
  if (words.length === 0) return items.map(() => 0)
  return items.map((it) => {
    const title = new Set(tokenize(it.title))
    const tags = new Set(it.tags.flatMap((t) => tokenize(t)))
    const text = new Set(tokenize(`${it.summary} ${it.description ?? ''}`))
    let sum = 0
    for (const w of words) sum += title.has(w) ? 3 : tags.has(w) ? 2 : text.has(w) ? 1 : 0
    return sum / (3 * words.length)
  })
}

function build(query: string, items: readonly YouItem[], picks: Ranked[], approximate: boolean): YouResult {
  const nearest = picks.map((p) => ({ id: items[p.index].id, title: items[p.index].title, score: p.score }))
  const position = weightedPosition(picks.map((p) => ({ score: p.score, position: items[p.index].position })))
  return { query, nearest, indices: picks.map((p) => p.index), position, approximate }
}

/** Keyword-only result, or null when no word overlaps anything. */
export function keywordResult(query: string, items: readonly YouItem[]): YouResult | null {
  const picks = rankScores(keywordScores(query, items)).filter((p) => p.score > 0)
  return picks.length > 0 ? build(query, items, picks, true) : null
}

/**
 * Embed `query` and find where it lands. A missing embedder or any error (offline, blocked CDN,
 * old browser, odd output) drops to the keyword fallback; null means that found nothing either.
 */
export async function computeYou(query: string, items: readonly YouItem[], embedder: Embedder | null): Promise<YouResult | null> {
  const q = query.trim()
  if (!q || items.length === 0) return null
  if (embedder) {
    try {
      const vec = await embedder(q)
      const v = Array.from(vec)
      const dims = items[0].embedding.length
      if (v.length === dims && v.every(Number.isFinite)) return build(q, items, topK(v, items), false)
    } catch {
      // fall through to the keyword scorer
    }
  }
  return keywordResult(q, items)
}

/** Whether pressing Enter on this query should embed it (rather than focus a search hit). */
export function embedOnEnter(query: string, matchCount: number): boolean {
  const q = query.trim()
  if (q.length < MIN_QUERY_CHARS) return false
  return matchCount === 0 || tokenize(q).length >= 3
}

/** Whether to offer the "embed me" affordance at all (any non-trivial text). */
export function canEmbed(query: string): boolean {
  return query.trim().length >= MIN_QUERY_CHARS
}

export const TIMED_OUT: unique symbol = Symbol('timed out')

/** Resolves with `p`, or TIMED_OUT after `ms`. `p` is left running, so a slow load can still finish for next time. */
export function raceTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(TIMED_OUT), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e: unknown) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

export const fmtScore = (s: number): string => s.toFixed(2)

/** The Fig. 1b caption as plain text: label and body. */
export function youCaption(r: Pick<YouResult, 'nearest' | 'approximate'>): { label: string; text: string } {
  const near = r.nearest.map((n) => `${n.title.toUpperCase()} (${fmtScore(n.score)})`).join(' · ')
  return {
    label: 'Fig. 1b.',
    text: ` You, embedded. Nearest: ${near}.${r.approximate ? ' Approximate: matched on keywords, the model could not load.' : ''}`,
  }
}

/** Status line for screen readers. */
export function youStatus(r: Pick<YouResult, 'nearest' | 'approximate'>): string {
  const near = r.nearest.map((n) => `${n.title} ${fmtScore(n.score)}`).join(', ')
  return `Your sentence is placed in the figure${r.approximate ? ' (approximate, by keywords)' : ''}. Nearest: ${near}.`
}

export interface EmbedDetail {
  query: string
  nearest: { id: string; title: string; score: number }[]
  position: [number, number, number]
}

/** Detail for `visit:embed` (a copy, so listeners cannot mutate the figure's state). */
export function embedDetail(r: Pick<YouResult, 'query' | 'nearest' | 'position'>): EmbedDetail {
  return {
    query: r.query,
    nearest: r.nearest.map((n) => ({ id: n.id, title: n.title, score: n.score })),
    position: [r.position[0], r.position[1], r.position[2]],
  }
}

export function focusDetail(id: string): { id: string } {
  return { id }
}

/** Fire a `visit:*` CustomEvent on `target` (window in the page). */
export function dispatchVisit(target: EventTarget, type: string, detail: unknown): void {
  target.dispatchEvent(new CustomEvent(type, { detail }))
}

/** Loading line while the weights stream in, with a percentage when known. */
export function loadingText(percent: number | null): string {
  return percent === null || !Number.isFinite(percent) ? LOADING_TEXT : `${LOADING_TEXT} · ${Math.min(100, Math.max(0, Math.round(percent)))}%`
}
