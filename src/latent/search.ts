/** v1 keyword search over projects. Pure and deterministic; semantic search is v1.1. */

export interface Searchable {
  id: string
  title: string
  summary: string
  description: string
  tags: readonly string[]
}

export const FIELD_WEIGHTS = {
  title: 5,
  tags: 4,
  summary: 2,
  description: 1,
} as const

/** How strongly a query token matches a field token. */
export const MATCH = {
  exact: 1,
  /** Field token starts with the query token ("chat" -> "chatbot"). */
  prefix: 0.7,
  /** Query token starts with the field token ("chatbot" -> "chat"). */
  stem: 0.5,
  /** Query token appears inside a longer field token. */
  substring: 0.35,
} as const

const STOP_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'for', 'to', 'with', 'in', 'on', 'or', 'my'])

/** Lowercase word tokens (letters and digits, any script). */
export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

function queryTokens(query: string): string[] {
  const tokens = tokenize(query)
  const meaningful = tokens.filter((t) => !STOP_WORDS.has(t))
  return [...new Set(meaningful.length > 0 ? meaningful : tokens)]
}

function tokenMatch(q: string, field: readonly string[]): number {
  let best = 0
  for (const t of field) {
    if (t === q) return MATCH.exact
    if (q.length >= 2 && t.startsWith(q)) best = Math.max(best, MATCH.prefix)
    else if (t.length >= 4 && q.startsWith(t)) best = Math.max(best, MATCH.stem)
    else if (q.length >= 3 && t.includes(q)) best = Math.max(best, MATCH.substring)
  }
  return best
}

interface Indexed {
  title: string[]
  tags: string[]
  summary: string[]
  description: string[]
}

function index(item: Searchable): Indexed {
  return {
    title: tokenize(item.title),
    tags: item.tags.flatMap(tokenize),
    summary: tokenize(item.summary),
    description: tokenize(item.description),
  }
}

/**
 * Score one item. Each query token adds its best weighted match per field; the total is
 * scaled by the share of query tokens that matched anything, so items covering the
 * whole query beat items that match one word many times.
 */
export function scoreItem(query: string, item: Searchable): number {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return 0
  const idx = index(item)
  let score = 0
  let matched = 0
  for (const q of tokens) {
    let s = 0
    for (const field of Object.keys(FIELD_WEIGHTS) as (keyof typeof FIELD_WEIGHTS)[]) {
      s += FIELD_WEIGHTS[field] * tokenMatch(q, idx[field])
    }
    if (s > 0) matched++
    score += s
  }
  // Whole-phrase bonus: the query equals a tag or appears in the title.
  const phrase = tokens.join(' ')
  if (tokens.length > 1) {
    if (item.tags.some((t) => tokenize(t).join(' ') === phrase)) score += FIELD_WEIGHTS.tags
    if (idx.title.join(' ').includes(phrase)) score += FIELD_WEIGHTS.title
  }
  return score * (matched / tokens.length)
}

export interface SearchResult {
  id: string
  score: number
}

/** Items with a positive score, best first. Ties keep the input order. */
export function rankProjects(query: string, items: readonly Searchable[]): SearchResult[] {
  return items
    .map((item, order) => ({ id: item.id, score: scoreItem(query, item), order }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ id, score }) => ({ id, score }))
}
