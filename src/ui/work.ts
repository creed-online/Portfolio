import type { EmbeddedData, EmbeddedProject } from '../data/projects'
import { linkKind, projectUrl, urlHost, type LinkKind } from '../data/links'
import { cosine } from '../data/vectors'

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
  /** Where the row opens (projectUrl), or null. */
  url: string | null
  kind: LinkKind | null
  /** e.g. "argoes.app", for the preview caption. */
  host: string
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
      url: projectUrl(it),
      kind: linkKind(it),
      host: urlHost(projectUrl(it) ?? ''),
    }))
}

function span(className: string, text: string, label?: string): HTMLSpanElement {
  const s = document.createElement('span')
  s.className = className
  s.textContent = text
  if (label) s.dataset.label = label
  return s
}

/** The mono tag at the end of a row's title: "LIVE ↗", "REPO ↗" or "". */
export function rowTag(kind: LinkKind | null): string {
  return kind === 'live' ? 'LIVE ↗' : kind === 'repo' ? 'REPO ↗' : ''
}

/**
 * Replaces the children of the work list (`<ol>`) with one row per entry. Each row is the link
 * itself: it opens the project in a new tab. Rows without a link fall back to Fig. 1.
 */
export function renderWorkRows(list: HTMLElement, rows: readonly WorkRow[]): void {
  const items = rows.map((row) => {
    const li = document.createElement('li')
    const a = document.createElement('a')
    a.className = 'work__row'
    a.dataset.projectId = row.id
    const title = span('work__title', row.title)
    if (row.url) {
      a.href = row.url
      a.target = '_blank'
      a.rel = 'noopener'
      title.append(' ', span('work__tag', rowTag(row.kind)), span('visually-hidden', ' (opens in a new tab)'))
    } else {
      a.href = '#latent'
    }
    a.append(
      span('work__n', row.n),
      title,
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
