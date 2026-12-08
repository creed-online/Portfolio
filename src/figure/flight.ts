/**
 * Fly-through for Fig. 1: a guided camera flight along a nearest-neighbour path
 * (project -> its nearest skill or tool -> next project ...). Pure maths and text, no DOM.
 */
import { cosine } from '../data/vectors'
import { lerp } from './orbit'

/** Seconds to fly between two stops. */
export const STOP_S = 1.2
/** Seconds auto-advance waits at a stop. */
export const DWELL_S = 4
export const DEFAULT_STOPS = 5
/** How much closer than the fitted view the camera sits at a stop. */
export const FLIGHT_ZOOM = 1.9
export const FLY_LABEL = 'Fly through'

export interface PathItem {
  id: string
  kind: string
  embedding: readonly number[]
}

/**
 * Indices of a path of up to `stops` items starting at `start`, with no repeats. From a project the
 * next stop is its most similar unvisited skill or tool; from a skill or tool, its most similar
 * unvisited project. When that kind has run out it takes the most similar unvisited item of any
 * kind. Ties keep data order. Shorter than `stops` only when there are fewer items.
 */
export function buildPath(items: readonly PathItem[], start: number, stops = DEFAULT_STOPS): number[] {
  if (start < 0 || start >= items.length || stops <= 0) return []
  const path = [start]
  const seen = new Set(path)
  while (path.length < Math.min(stops, items.length)) {
    const cur = items[path[path.length - 1]]
    const wantProject = cur.kind !== 'project'
    let best = -1
    let bestScore = -Infinity
    let anyBest = -1
    let anyScore = -Infinity
    for (let i = 0; i < items.length; i++) {
      if (seen.has(i)) continue
      const s = cosine(cur.embedding, items[i].embedding)
      if (s > anyScore) {
        anyScore = s
        anyBest = i
      }
      if ((items[i].kind === 'project') === wantProject && s > bestScore) {
        bestScore = s
        best = i
      }
    }
    const next = best >= 0 ? best : anyBest
    if (next < 0) break
    path.push(next)
    seen.add(next)
  }
  return path
}

export interface StopItem extends PathItem {
  title: string
  summary: string
}

export interface FlightStop {
  index: number
  id: string
  title: string
  kind: string
  summary: string
  /** Cosine similarity to the previous stop; null at the start. */
  similarity: number | null
}

export function pathStops(items: readonly StopItem[], path: readonly number[]): FlightStop[] {
  return path.map((index, k) => {
    const it = items[index]
    return {
      index,
      id: it.id,
      title: it.title,
      kind: it.kind,
      summary: it.summary,
      similarity: k === 0 ? null : cosine(items[path[k - 1]].embedding, it.embedding),
    }
  })
}

/** The first sentence, cut to `max` characters with an ellipsis. */
export function oneLine(text: string, max = 110): string {
  const t = text.trim().replace(/\s+/g, ' ')
  const m = t.match(/^.*?[.!?](?=\s|$)/)
  const s = m ? m[0] : t
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`
}

export interface StopCaption {
  kicker: string
  title: string
  summary: string
  /** "0.62 similar to the previous stop", or "start" for the first. */
  similarity: string
}

export function stopCaption(stop: FlightStop, at: number, total: number): StopCaption {
  return {
    kicker: `Stop ${at + 1} of ${total} · ${stop.kind}`,
    title: stop.title,
    summary: oneLine(stop.summary),
    similarity: stop.similarity === null ? 'start of the path' : `${stop.similarity.toFixed(2)} similar to the previous stop`,
  }
}

/** Screen-reader announcement for a stop. */
export function stopStatus(c: StopCaption): string {
  return `${c.kicker}: ${c.title}. ${c.summary} ${c.similarity}.`
}

/** Next or previous stop index; clamps at the ends (no wrap). */
export function stepIndex(at: number, dir: 1 | -1, total: number): number {
  return Math.min(Math.max(0, at + dir), Math.max(0, total - 1))
}

/** The camera at a stop: the group-local point looked at, how much closer than fitted (0..1 of FLIGHT_ZOOM) and the cloud's rotation. */
export interface CamPose {
  fx: number
  fy: number
  fz: number
  /** 0 = the normal fitted view, 1 = in at the stop. */
  amount: number
  yaw: number
  pitch: number
}

export const allocPose = (): CamPose => ({ fx: 0, fy: 0, fz: 0, amount: 0, yaw: 0, pitch: 0 })

export function copyPose(from: CamPose, to: CamPose): CamPose {
  to.fx = from.fx
  to.fy = from.fy
  to.fz = from.fz
  to.amount = from.amount
  to.yaw = from.yaw
  to.pitch = from.pitch
  return to
}

/** Smooth start and end (cubic ease in-out), t clamped to 0..1. */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/**
 * Pose `elapsed` seconds into a leg from `from` to `to` lasting `duration` s. A zero duration
 * (reduced motion) cuts straight to `to`.
 */
export function flightPose(from: CamPose, to: CamPose, elapsed: number, duration: number, out: CamPose): CamPose {
  const t = duration > 0 ? easeInOut(elapsed / duration) : 1
  out.fx = lerp(from.fx, to.fx, t)
  out.fy = lerp(from.fy, to.fy, t)
  out.fz = lerp(from.fz, to.fz, t)
  out.amount = lerp(from.amount, to.amount, t)
  out.yaw = lerp(from.yaw, to.yaw, t)
  out.pitch = lerp(from.pitch, to.pitch, t)
  return out
}

/** True once a leg has run its course. */
export const legDone = (elapsed: number, duration: number): boolean => !(duration > 0) || elapsed >= duration

/** Auto-advance: whether to move on after `dwell` s at a stop. */
export function shouldAdvance(auto: boolean, dwell: number, at: number, total: number): boolean {
  return auto && at < total - 1 && dwell >= DWELL_S
}

/** Whether a flight may start: not while a game loads or runs, not on the SVG fallback. */
export function canFly(webgl: boolean, gameBusy: boolean): boolean {
  return webgl && !gameBusy
}

/** Where the header "Fly through" button starts the tour: the first project in data order (else the first item). */
export function tourStart(items: readonly PathItem[]): number {
  const i = items.findIndex((it) => it.kind === 'project')
  return items.length ? Math.max(0, i) : -1
}

export interface TourButtonState {
  hidden: boolean
  /** The visible words; the plane glyph is drawn by CSS and is not part of the name. */
  label: string
  /** Shown but aria-disabled (a game is running); the title says why. */
  disabled: boolean
}

/** The header button: hidden without WebGL, "End fly-through" while flying, disabled during a game. */
export function tourButton(webgl: boolean, gameBusy: boolean, flying: boolean): TourButtonState {
  if (!webgl) return { hidden: true, label: FLY_LABEL, disabled: false }
  // The label swaps (like Flatten to 2D / Back to 3D); no aria-pressed on top of a changing name.
  if (flying) return { hidden: false, label: 'End fly-through', disabled: false }
  return { hidden: false, label: FLY_LABEL, disabled: gameBusy }
}

interface NodeLike {
  contains(other: unknown): boolean
}

/**
 * Whether a flight shortcut (Escape, arrows) should act on a key event with this target: focus on the
 * page body, inside the figure, or on one of the figure's own controls outside it (the header button).
 */
export function ownsFlightKey(target: unknown, body: unknown, root: NodeLike, controls: readonly unknown[] = []): boolean {
  if (!target || target === body) return true
  return root.contains(target) || controls.includes(target)
}
