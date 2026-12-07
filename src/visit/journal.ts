/**
 * The visit journal: what this visitor did on the page, kept in memory only (no storage, no network)
 * so "Print this issue" can turn it into a poster. The reducer is pure; mountJournal wires it to the page.
 *
 * Other modules (Fig. 1) report through window CustomEvents:
 *   visit:embed  detail { query, nearest: [{id, title, score}], position: [x, y, z] }
 *   visit:focus  detail { id }
 */

export interface Match {
  id: string
  title: string
  score: number
}

export interface EmbedRecord {
  query: string
  nearest: Match[]
  position: [number, number, number] | null
}

/** One stop on the visitor's trail through the map. */
export type PathStop = { kind: 'focus' | 'open'; id: string } | { kind: 'query'; position: [number, number, number] }

export interface VisitState {
  startedAt: number
  /** Visible time already banked (ms) and when the page last became visible (null while hidden). */
  visibleMs: number
  visibleSince: number | null
  /** Section ids in the order first seen. */
  sections: string[]
  /** Project ids opened, in order, without repeats. */
  opened: string[]
  embeds: EmbedRecord[]
  path: PathStop[]
}

export type VisitEvent =
  | { type: 'section'; id: string }
  | { type: 'open'; id: string }
  | { type: 'embed'; detail: unknown }
  | { type: 'focus'; id: string }
  | { type: 'visibility'; visible: boolean; at: number }

export function initialState(now: number, visible = true): VisitState {
  return { startedAt: now, visibleMs: 0, visibleSince: visible ? now : null, sections: [], opened: [], embeds: [], path: [] }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Work rows without a destination link to #latent; opening those is not opening a project. */
export function rowOpensProject(href: string | null): boolean {
  return !!href && !href.startsWith('#')
}

/** Validates the (untrusted) detail of a visit:embed event. Null when unusable. */
export function parseEmbed(detail: unknown): EmbedRecord | null {
  if (!isObj(detail) || !isStr(detail.query)) return null
  const nearest: Match[] = []
  if (Array.isArray(detail.nearest)) {
    for (const m of detail.nearest) {
      if (isObj(m) && isStr(m.id) && isNum(m.score)) {
        const id = m.id.slice(0, 120)
        nearest.push({ id, title: isStr(m.title) ? m.title.slice(0, 120) : id, score: m.score })
      }
    }
  }
  const p = detail.position
  const position = Array.isArray(p) && p.length >= 2 && p.every(isNum) ? ([p[0], p[1], p[2] ?? 0] as [number, number, number]) : null
  return { query: detail.query.trim().slice(0, 120), nearest: nearest.slice(0, 5), position }
}

const MAX_PATH = 40

function addStop(path: PathStop[], stop: PathStop): PathStop[] {
  const prev = path[path.length - 1]
  if (prev && prev.kind === stop.kind && JSON.stringify(prev) === JSON.stringify(stop)) return path
  return [...path, stop].slice(-MAX_PATH)
}

export function reduce(state: VisitState, ev: VisitEvent): VisitState {
  switch (ev.type) {
    case 'section':
      return state.sections.includes(ev.id) ? state : { ...state, sections: [...state.sections, ev.id] }
    case 'open':
      return {
        ...state,
        opened: state.opened.includes(ev.id) ? state.opened : [...state.opened, ev.id],
        path: addStop(state.path, { kind: 'open', id: ev.id }),
      }
    case 'focus':
      return isStr(ev.id) ? { ...state, path: addStop(state.path, { kind: 'focus', id: ev.id }) } : state
    case 'embed': {
      const rec = parseEmbed(ev.detail)
      if (!rec) return state
      return {
        ...state,
        embeds: [...state.embeds, rec].slice(-10),
        path: rec.position ? addStop(state.path, { kind: 'query', position: rec.position }) : state.path,
      }
    }
    case 'visibility':
      if (ev.visible) return state.visibleSince === null ? { ...state, visibleSince: ev.at } : state
      return state.visibleSince === null
        ? state
        : { ...state, visibleMs: state.visibleMs + Math.max(0, ev.at - state.visibleSince), visibleSince: null }
  }
}

/** Time the page was visible, in whole seconds. */
export function secondsOnPage(state: VisitState, now: number): number {
  const live = state.visibleSince === null ? 0 : Math.max(0, now - state.visibleSince)
  return Math.round((state.visibleMs + live) / 1000)
}

/** "42 s", "3 min 05 s". */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "8 December 2026". */
export function formatDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** Issue number from the date: two-digit year and day of the year, "26.342". */
export function issueNumber(d: Date): string {
  const start = Date.UTC(d.getFullYear(), 0, 0)
  const day = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86_400_000)
  return `${String(d.getFullYear() % 100).padStart(2, '0')}.${String(day).padStart(3, '0')}`
}

// ---- live journal (browser only) ----

let state: VisitState | null = null

export function getVisit(): VisitState {
  return state ?? initialState(Date.now())
}

/** Section ids worth recording. */
const SECTION_SELECTOR = 'main section[id], footer#contact'

export function mountJournal(): void {
  if (state) return
  const now = () => Date.now()
  state = initialState(now(), document.visibilityState !== 'hidden')
  const dispatch = (ev: VisitEvent): void => {
    if (state) state = reduce(state, ev)
  }

  window.addEventListener('visit:embed', (e) => dispatch({ type: 'embed', detail: (e as CustomEvent).detail }))
  window.addEventListener('visit:focus', (e) => {
    const id = (e as CustomEvent<{ id?: unknown }>).detail?.id
    if (typeof id === 'string') dispatch({ type: 'focus', id })
  })
  document.addEventListener('visibilitychange', () =>
    dispatch({ type: 'visibility', visible: document.visibilityState !== 'hidden', at: now() }),
  )

  // Opened projects: a work row, or its case-study link.
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target instanceof Element ? e.target : null
      const row = target?.closest<HTMLElement>('a.work__row[data-project-id]')
      if (row?.dataset.projectId) {
        if (rowOpensProject(row.getAttribute('href'))) dispatch({ type: 'open', id: row.dataset.projectId })
        return
      }
      const paper = target?.closest<HTMLAnchorElement>('a.work__paper')
      const m = paper?.getAttribute('href')?.match(/work\/([^/]+)\/?$/)
      if (m) dispatch({ type: 'open', id: m[1] })
    },
    { capture: true },
  )

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) if (en.isIntersecting && en.target.id) dispatch({ type: 'section', id: en.target.id })
      },
      { threshold: 0.3 },
    )
    document.querySelectorAll(SECTION_SELECTOR).forEach((el) => io.observe(el))
  }
  dispatch({ type: 'section', id: 'hero' }) // the top of the page is seen on arrival
}
