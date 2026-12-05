import type { EmbeddedData, EmbeddedProject } from '../data/projects'

/** Cosine similarity of two vectors (0 when either is all zeros). Uses the shorter length. */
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
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb)
}

/**
 * The item in `items` whose embedding is most similar to `item`'s, excluding `item` itself
 * (matched by id). Ties keep the earlier item. Null when there is no other item.
 */
export function nearestNeighbour<T extends Pick<EmbeddedProject, 'id' | 'embedding'>>(
  item: T,
  items: readonly T[],
): T | null {
  let best: T | null = null
  let bestScore = -Infinity
  for (const other of items) {
    if (other.id === item.id) continue
    const score = cosine(item.embedding, other.embedding)
    if (score > bestScore) {
      best = other
      bestScore = score
    }
  }
  return best
}

export interface WorkRow {
  /** Two-digit row number, "01" upwards. */
  n: string
  id: string
  title: string
  /** Title of the nearest item of any kind (project, skill or tool). */
  neighbour: string
  cluster: string
  year: number
}

/** Rows for the work index: projects only, newest first, each with its nearest neighbour. */
export function buildWorkRows(data: EmbeddedData): WorkRow[] {
  const clusterName = new Map(data.clusters.map((c) => [c.id, c.name]))
  return data.items
    .filter((it) => it.kind === 'project')
    .sort((a, b) => b.year - a.year) // stable: equal years keep data order
    .map((it, i) => ({
      n: String(i + 1).padStart(2, '0'),
      id: it.id,
      title: it.title,
      neighbour: nearestNeighbour(it, data.items)?.title ?? '—',
      cluster: clusterName.get(it.cluster) ?? '—',
      year: it.year,
    }))
}

function span(className: string, text: string, label?: string): HTMLSpanElement {
  const s = document.createElement('span')
  s.className = className
  s.textContent = text
  if (label) s.dataset.label = label
  return s
}

/** Replaces the children of the work list (`<ol>`) with one linked row per entry. */
export function renderWorkRows(list: HTMLElement, rows: readonly WorkRow[], href = '#latent'): void {
  const items = rows.map((row) => {
    const li = document.createElement('li')
    const a = document.createElement('a')
    a.className = 'work__row'
    a.href = href
    a.dataset.projectId = row.id
    a.append(
      span('work__n', row.n),
      span('work__title', row.title),
      span('work__nn', `→ ${row.neighbour}`, 'Nearest neighbour'),
      span('work__cluster', row.cluster, 'Cluster'),
      span('work__year', String(row.year), 'Year'),
    )
    li.append(a)
    return li
  })
  list.replaceChildren(...items)
}

/** Plain text caption numbers for Fig. 1, e.g. "14 projects, skills and tools ... (384-d)". */
export function latentCaption(data: EmbeddedData): string {
  return `${data.items.length} projects, skills and tools, embedded with MiniLM (${data.meta.dims}-d) and projected with ${data.meta.method.toUpperCase()}. Filled dots are shipped projects; the highlighted one is the nearest match to your search.`
}

/** Visually hidden list of every item (title, kind, cluster, summary) for SEO and screen readers. */
export function renderLatentIndex(container: HTMLElement, data: EmbeddedData): void {
  const clusterName = new Map(data.clusters.map((c) => [c.id, c.name]))
  const heading = document.createElement('h3')
  heading.textContent = 'Everything in Fig. 1'
  const ul = document.createElement('ul')
  for (const it of data.items) {
    const li = document.createElement('li')
    const title = document.createElement('strong')
    title.textContent = it.title
    li.append(title, ` (${it.kind}, ${clusterName.get(it.cluster) ?? 'unclustered'}, ${it.year}): ${it.summary}`)
    ul.append(li)
  }
  container.replaceChildren(heading, ul)
}

/** True for a plain left click: no modifier keys, so "open in new tab" and friends keep working. */
export function isPlainClick(e: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
}

/** The project id of the work row a click landed on, or null. Works with any element inside the row. */
export function rowProjectId(target: EventTarget | null): string | null {
  const el = target as { closest?: (sel: string) => { dataset?: DOMStringMap } | null } | null
  const row = el && typeof el.closest === 'function' ? el.closest('[data-project-id]') : null
  return row?.dataset?.projectId ?? null
}
