/**
 * Geometry for the Nearest Neighbour connector in Fig. 1: the dashed line from the player's
 * pick to the true neighbour (and the faint hover preview to the round card). Pure; the
 * figure calls it every frame with the freshly projected dots, so the line follows any
 * rotation, sway or resize. Allocation-free when given an `out` segment.
 */

export interface Segment {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface Point {
  x: number
  y: number
}

/** Space between a dot's edge and the end of the line. */
export const CONNECTOR_GAP_PX = 3
/** Shorter than this (after trimming) and there is nothing worth drawing. */
export const CONNECTOR_MIN_PX = 4

export function allocSegment(): Segment {
  return { x1: NaN, y1: NaN, x2: NaN, y2: NaN }
}

/**
 * The connector from `a` to `b`, in CSS px, trimmed so it starts and ends just outside the
 * dots (radii `ra`, `rb` in CSS px). `scale` converts the input points to CSS px: 1 when they
 * already are (the views project into CSS px), 1 / devicePixelRatio for device-pixel points.
 * Returns null when either point is off screen (NaN) or the dots touch.
 */
export function connector(a: Point, b: Point, ra: number, rb: number, scale = 1, out: Segment = allocSegment()): Segment | null {
  const ax = a.x * scale
  const ay = a.y * scale
  const bx = b.x * scale
  const by = b.y * scale
  if (!(Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(bx) && Number.isFinite(by))) return null
  const dx = bx - ax
  const dy = by - ay
  const len = Math.hypot(dx, dy)
  const ta = Math.max(0, ra) + CONNECTOR_GAP_PX
  const tb = Math.max(0, rb) + CONNECTOR_GAP_PX
  if (len - ta - tb < CONNECTOR_MIN_PX) return null
  const ux = dx / len
  const uy = dy / len
  out.x1 = ax + ux * ta
  out.y1 = ay + uy * ta
  out.x2 = bx - ux * tb
  out.y2 = by - uy * tb
  return out
}

/** The corner of a rect nearest to `p`. */
export function nearestCorner(r: { x: number; y: number; w: number; h: number }, p: Point, out: Point = { x: 0, y: 0 }): Point {
  out.x = p.x < r.x + r.w / 2 ? r.x : r.x + r.w
  out.y = p.y < r.y + r.h / 2 ? r.y : r.y + r.h
  return out
}

/**
 * True when the segment crosses (or lies inside) the rect grown by `pad` on every side.
 * Liang–Barsky clipping; no allocation.
 */
export function segmentHitsRect(s: Segment, x: number, y: number, w: number, h: number, pad = 0): boolean {
  const dx = s.x2 - s.x1
  const dy = s.y2 - s.y1
  clip0 = 0
  clip1 = 1
  return (
    clip(-dx, s.x1 - (x - pad)) &&
    clip(dx, x + w + pad - s.x1) &&
    clip(-dy, s.y1 - (y - pad)) &&
    clip(dy, y + h + pad - s.y1)
  )
}

let clip0 = 0
let clip1 = 1
/** One Liang–Barsky edge test; narrows [clip0, clip1] and returns false once it is empty. */
function clip(p: number, q: number): boolean {
  if (p === 0) return q >= 0
  const t = q / p
  if (p < 0) {
    if (t > clip1) return false
    if (t > clip0) clip0 = t
  } else {
    if (t < clip0) return false
    if (t < clip1) clip1 = t
  }
  return true
}
