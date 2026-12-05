/** Nearest neighbours in embedding space (cosine similarity). Pure. */

export interface Embedded {
  id: string
  embedding: readonly number[]
}

export interface Neighbour {
  id: string
  score: number
}

/** Cosine similarity of two equal-length vectors; 0 when either is all zeros. */
export function cosine(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length)
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0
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
