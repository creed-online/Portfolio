/** Point and label styles for Fig. 1, derived from the data and the search/hover state. Pure. */

import type { ProjectKind } from '../data/projects'
import { rankProjects, type Searchable } from '../latent/search'

export const PAPER = '#EFECE6'
export const INK = '#121212'
export const INFRARED = '#FF2E4D'
export const MUTED = '#6B675F'

/** Dot diameters in CSS px. `hot` is the infrared core; its rings add HOT_RING_PX each side. */
export const DOT_PX = { project: 14, skill: 10, tool: 10, hot: 22 } as const
export const HOT_RING_PX = 8
export const RING_WIDTH_PX = 1.75
export const HOVER_SCALE = 1.4
export const DIM_ALPHA = 0.25

export interface SearchState {
  query: string
  /** Matching ids, best first. */
  ranked: string[]
  /** null when there is no active query (nothing is dimmed). */
  matches: Set<string> | null
  /** The single infrared point, or null. */
  best: string | null
}

export const EMPTY_SEARCH: SearchState = { query: '', ranked: [], matches: null, best: null }

/** Keyword search (src/latent/search.ts) folded into the figure's state. */
export function searchState(query: string, items: readonly Searchable[]): SearchState {
  const q = query.trim()
  if (!q) return EMPTY_SEARCH
  const ranked = rankProjects(q, items).map((r) => r.id)
  return { query: q, ranked, matches: new Set(ranked), best: ranked[0] ?? null }
}

/** Per-point style attributes, one entry per item in data order (WebGL attributes / SVG). */
export interface PointStyles {
  /** 1 = filled ink dot (project), 2 = hovered project (infrared fill), 0 = hollow ring (skill / tool). */
  fill: Float32Array
  /** 1 = the infrared best match. */
  hot: Float32Array
  /** Total sprite diameter in CSS px (includes the hot rings and hover scale). */
  size: Float32Array
  /** 1 or DIM_ALPHA. */
  alpha: Float32Array
}

export interface StyleItem {
  id: string
  kind: ProjectKind
}

export function allocStyles(n: number): PointStyles {
  return { fill: new Float32Array(n), hot: new Float32Array(n), size: new Float32Array(n), alpha: new Float32Array(n) }
}

/** Sprite diameter for one point (CSS px). */
export function dotSize(kind: ProjectKind, hot: boolean, hovered: boolean): number {
  const base = hot ? DOT_PX.hot + 2 * HOT_RING_PX : DOT_PX[kind]
  return hovered ? base * HOVER_SCALE : base
}

export function pointStyles(
  items: readonly StyleItem[],
  search: SearchState,
  hovered: number,
  out: PointStyles = allocStyles(items.length),
): PointStyles {
  items.forEach((it, i) => {
    const hot = search.best === it.id
    out.fill[i] = it.kind === 'project' ? (i === hovered && !hot ? 2 : 1) : 0
    out.hot[i] = hot ? 1 : 0
    out.size[i] = dotSize(it.kind, hot, i === hovered)
    out.alpha[i] = search.matches && !search.matches.has(it.id) ? DIM_ALPHA : 1
  })
  return out
}

/**
 * Label priority order (indices, most important first): the hot match, the hovered item,
 * then search matches in rank order, then projects, skills, tools (data order within).
 */
export function labelOrder(items: readonly StyleItem[], search: SearchState, hovered: number): number[] {
  const kindRank: Record<ProjectKind, number> = { project: 0, skill: 1, tool: 2 }
  const rank = new Map(search.ranked.map((id, r) => [id, r]))
  const key = (i: number): number => {
    const it = items[i]
    if (search.best === it.id) return -2e6
    if (i === hovered) return -1e6
    const r = rank.get(it.id)
    if (r !== undefined) return -1e5 + r
    return kindRank[it.kind] * 1000 + i
  }
  return items.map((_, i) => i).sort((a, b) => key(a) - key(b))
}

/** Nearest Neighbour (src/games/nn): what the figure shows while the game runs. */
export interface GameLook {
  /** 'prompt' waits for a click; 'reveal' and 'end' show the last pick against the true neighbour. */
  phase: 'prompt' | 'reveal' | 'end'
  /** The prompt's source item: its dot and label are hidden. */
  hidden: string | null
  pick: string | null
  /** The true neighbour: the single infrared dot. */
  best: string | null
}

/** Dot opacity while a game prompt is up. */
export const GAME_DIM_ALPHA = 0.55
/** The picked dot on reveal: paper fill, ink ring. */
export const PICK_DOT_PX = 16

/** Point styles during the game (replaces pointStyles; no search, no infrared hover fill). */
export function gameStyles(
  items: readonly StyleItem[],
  look: GameLook,
  hovered: number,
  out: PointStyles = allocStyles(items.length),
): PointStyles {
  const revealing = look.phase !== 'prompt'
  items.forEach((it, i) => {
    const isBest = revealing && look.best === it.id
    const isPick = revealing && look.pick === it.id && !isBest
    out.hot[i] = isBest ? 1 : 0
    out.fill[i] = isPick ? 0 : it.kind === 'project' ? 1 : 0
    out.size[i] = isBest ? dotSize(it.kind, true, false) : isPick ? PICK_DOT_PX : dotSize(it.kind, false, !revealing && i === hovered)
    out.alpha[i] = look.hidden === it.id ? 0 : isBest || isPick ? 1 : revealing ? DIM_ALPHA : GAME_DIM_ALPHA
  })
  return out
}

/** Label order during the game: the true neighbour, the pick, the hovered item, then the usual order. */
export function gameLabelOrder(items: readonly StyleItem[], look: GameLook, hovered: number): number[] {
  const base = labelOrder(items, EMPTY_SEARCH, hovered)
  const first = (look.phase === 'prompt' ? [] : [look.best, look.pick]).map((id) => items.findIndex((it) => it.id === id)).filter((i) => i >= 0)
  return [...new Set([...first, ...base])]
}
