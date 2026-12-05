/**
 * The one-time "think you can read embeddings? ▶ play" nudge under Fig. 1. Pure decision
 * logic plus a storage wrapper that never throws (private modes can refuse sessionStorage).
 */

export const NUDGE_KEY = 'fig1:nn-nudge'
/** Show it after this much time with the figure on screen. */
export const NUDGE_AFTER_MS = 20_000

export interface NudgeState {
  /** Already shown this visit (or the visitor already played). */
  seen: boolean
  /** The game is running or loading. */
  playing: boolean
  /** The visitor has hovered a dot at least once. */
  hovered: boolean
  /** Total time the figure has been on screen, in ms. */
  visibleMs: number
}

export type NudgeEvent = 'leave' | 'tick'

/** True when the nudge should appear now: after a hover then leaving the figure, or after enough visible time. */
export function shouldNudge(s: NudgeState, event: NudgeEvent): boolean {
  if (s.seen || s.playing) return false
  if (event === 'leave') return s.hovered
  return s.visibleMs >= NUDGE_AFTER_MS
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function storage(): StorageLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

export function nudgeSeen(store: StorageLike | null = storage()): boolean {
  try {
    return store?.getItem(NUDGE_KEY) === '1'
  } catch {
    return false
  }
}

export function markNudgeSeen(store: StorageLike | null = storage()): void {
  try {
    store?.setItem(NUDGE_KEY, '1')
  } catch {
    // Storage refused (private mode, quota): the nudge may show again next visit, which is fine.
  }
}
