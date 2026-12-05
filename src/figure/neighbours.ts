/** Nearest neighbours in embedding space (cosine similarity). Pure. */
import { cosine } from '../data/vectors'

export interface Embedded {
  id: string
  embedding: readonly number[]
}

export interface Neighbour {
  id: string
  score: number
}

/** The `k` items most similar to `id` (itself excluded), best first. Ties keep input order. */
export function nearestNeighbours(items: readonly Embedded[], id: string, k = 3): Neighbour[] {
  const self = items.find((it) => it.id === id)
  if (!self || k <= 0) return []
  return items
    .map((it, order) => ({ id: it.id, score: it.id === id ? -Infinity : cosine(self.embedding, it.embedding), order }))
    .filter((r) => r.id !== id)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, k)
    .map(({ id: nid, score }) => ({ id: nid, score }))
}
