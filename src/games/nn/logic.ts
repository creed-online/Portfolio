/**
 * Nearest Neighbour, the Fig. 1 easter egg: a sentence from one item is the prompt, the
 * player clicks the dot they think is closest in meaning. Pure; no DOM.
 *
 * Scoring: there are no per-sentence embeddings at runtime, so the prompt's vector is its
 * source item's embedding (MiniLM-384). The source is hidden and can't be guessed. A round
 * scores the cosine of the pick against the source; the true neighbour is the other item
 * with the highest cosine. The game total is the sum over rounds of pick ÷ best (each
 * clamped to 0..1), so a perfect game is 5 / 5 whatever the raw cosines are.
 */
import { cosine } from '../../data/vectors'

export const ROUNDS = 5
export const MAX_PROMPT = 140
const MIN_PROMPT = 20

export interface NNItem {
  id: string
  title: string
  summary: string
  description: string
  embedding: readonly number[]
}

/** Splits prose into sentences at ". ", "! " or "? " followed by a capital, digit or quote. */
export function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘(])/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * One sentence for the prompt: the first description sentence of MIN..max chars, else the
 * summary when it fits, else the first sentence cut at a word boundary with "…".
 * Empty when the item has no usable text.
 */
export function promptSentence(item: Pick<NNItem, 'summary' | 'description'>, max = MAX_PROMPT): string {
  const fits = (s: string) => s.length >= MIN_PROMPT && s.length <= max
  const fromDesc = sentences(item.description).find(fits)
  if (fromDesc) return fromDesc
  const fromSummary = sentences(item.summary).find(fits)
  if (fromSummary) return fromSummary
  const first = sentences(item.description)[0] ?? sentences(item.summary)[0] ?? ''
  if (first.length < MIN_PROMPT) return ''
  const cut = first.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > MIN_PROMPT ? cut.slice(0, space) : cut).replace(/[\s,;:–—-]+$/, '')}…`
}

/** Small deterministic PRNG (mulberry32), returns floats in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Scored {
  id: string
  score: number
}

/** Cosine of the source's embedding against `guessId`; null for the source itself or an unknown id. */
export function scoreGuess(items: readonly NNItem[], sourceId: string, guessId: string): number | null {
  if (guessId === sourceId) return null
  const src = items.find((it) => it.id === sourceId)
  const g = items.find((it) => it.id === guessId)
  return src && g ? cosine(src.embedding, g.embedding) : null
}

/** The other item closest to the source (ties keep data order); null when there is none. */
export function trueNeighbour(items: readonly NNItem[], sourceId: string): Scored | null {
  const src = items.find((it) => it.id === sourceId)
  if (!src) return null
  let best: Scored | null = null
  for (const it of items) {
    if (it.id === sourceId) continue
    const score = cosine(src.embedding, it.embedding)
    if (!best || score > best.score) best = { id: it.id, score }
  }
  return best
}

export interface Round {
  sourceId: string
  prompt: string
  best: Scored
}

/** `count` rounds from distinct source items with a usable prompt, in a seeded random order. */
export function pickRounds(items: readonly NNItem[], rand: () => number, count = ROUNDS): Round[] {
  const pool: Round[] = []
  for (const it of items) {
    const prompt = promptSentence(it)
    const best = trueNeighbour(items, it.id)
    if (prompt && best) pool.push({ sourceId: it.id, prompt, best })
  }
  // Fisher–Yates, then take the first `count`.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count)
}

/** The round's points out of 1: pick ÷ best, clamped to 0..1. */
export function roundPoints(score: number, best: number): number {
  if (best <= 0) return score >= best ? 1 : 0
  return Math.min(1, Math.max(0, score / best))
}

export type Verdict = 'spot on' | 'close' | 'warm' | 'far'

/** Verdict by pick ÷ best: ≥ 0.98 spot on, ≥ 0.9 close, ≥ 0.75 warm, else far. */
export function verdict(score: number, best: number): Verdict {
  const r = roundPoints(score, best)
  if (r >= 0.98) return 'spot on'
  if (r >= 0.9) return 'close'
  if (r >= 0.75) return 'warm'
  return 'far'
}

/** True for the verdicts that earn an infrared chip on the end screen. */
export function isHit(v: Verdict): boolean {
  return v === 'spot on' || v === 'close'
}

/** The end one-liner for a total out of 5. */
export function endLine(total: number): string {
  if (total >= 4.5) return "you'd make a decent retriever."
  if (total >= 3.5) return 'a solid embedding model.'
  return 'more noise than signal. again?'
}

export interface RoundResult {
  guessId: string
  score: number
  best: Scored
  points: number
  verdict: Verdict
}

/** One game: the rounds, the results so far and where it is. */
export class NNGame {
  readonly rounds: readonly Round[]
  readonly results: RoundResult[] = []
  private readonly items: readonly NNItem[]
  index = 0

  constructor(items: readonly NNItem[], seed: number, count = ROUNDS) {
    this.items = items
    this.rounds = pickRounds(items, seededRandom(seed), count)
  }

  get round(): Round | null {
    return this.rounds[this.index] ?? null
  }

  /** 'prompt' waits for a guess, 'reveal' shows it, 'end' after the last reveal is dismissed. */
  get phase(): 'prompt' | 'reveal' | 'end' {
    if (this.index >= this.rounds.length) return 'end'
    return this.results.length > this.index ? 'reveal' : 'prompt'
  }

  get isLast(): boolean {
    return this.index >= this.rounds.length - 1
  }

  /** Scores a guess for the current round; null when it isn't allowed (wrong phase, the source, unknown). */
  guess(id: string): RoundResult | null {
    const r = this.round
    if (!r || this.phase !== 'prompt') return null
    const score = scoreGuess(this.items, r.sourceId, id)
    if (score === null) return null
    const res: RoundResult = { guessId: id, score, best: r.best, points: roundPoints(score, r.best.score), verdict: verdict(score, r.best.score) }
    this.results.push(res)
    return res
  }

  /** Moves past a reveal: to the next prompt, or to the end. */
  next(): void {
    if (this.phase === 'reveal') this.index++
  }

  /** Sum of the round points so far (out of the number of rounds). */
  get total(): number {
    return this.results.reduce((s, r) => s + r.points, 0)
  }

  /** Mean raw cosine of the picks so far, or null before the first guess. */
  get meanCos(): number | null {
    return this.results.length ? this.results.reduce((s, r) => s + r.score, 0) / this.results.length : null
  }
}
