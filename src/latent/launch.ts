/** Search to launch: "open argoes" + Enter opens the project. Pure. */

import { projectUrl, urlHost, type Linkable } from '../data/links'

export interface LaunchQuery {
  /** The query with a leading "open " removed (and trimmed). */
  query: string
  /** True when the visitor typed "open …". */
  explicitOpen: boolean
  /** True for "play" or "> play": start the Nearest Neighbour game. */
  play: boolean
}

const OPEN_PREFIX = /^\s*open\s+/i
const PLAY = /^\s*>?\s*play\s*$/i

export function parseLaunch(q: string): LaunchQuery {
  const explicitOpen = OPEN_PREFIX.test(q)
  return { query: (explicitOpen ? q.replace(OPEN_PREFIX, '') : q).trim(), explicitOpen, play: PLAY.test(q) }
}

export type LaunchTarget = { kind: 'open'; url: string } | { kind: 'focus'; id: string } | { kind: 'play' } | null

/** The Enter action for "play" / "> play". */
export const PLAY_TARGET: LaunchTarget = { kind: 'play' }

export interface LaunchItem extends Linkable {
  id: string
  kind: string
}

/** What Enter does for the current search: open the best project, turn to the best item, or nothing. */
export function launchTarget(state: { best: string | null }, items: readonly LaunchItem[]): LaunchTarget {
  if (!state.best) return null
  const it = items.find((x) => x.id === state.best)
  if (!it) return null
  const url = it.kind === 'project' ? projectUrl(it) : null
  return url ? { kind: 'open', url } : { kind: 'focus', id: it.id }
}

/** The hint under the search input, without the ↵ glyph: "open argoes.app", "show in figure", "play nearest neighbour" or "". */
export function launchHint(target: LaunchTarget): string {
  if (!target) return ''
  if (target.kind === 'play') return 'play nearest neighbour'
  return target.kind === 'open' ? `open ${urlHost(target.url)}` : 'show in figure'
}

/**
 * True when a box (viewport top/bottom in px) is shown well enough to play in: at least 90%
 * of it, or of the viewport when it is taller than that. The header Play button scrolls
 * Fig. 1 into view only when this is false.
 */
export function mostlyInView(top: number, bottom: number, viewportHeight: number): boolean {
  const h = bottom - top
  if (!(h > 0) || !(viewportHeight > 0)) return false
  const shown = Math.min(bottom, viewportHeight) - Math.max(top, 0)
  return shown >= 0.9 * Math.min(h, viewportHeight)
}
