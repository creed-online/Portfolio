/**
 * Greedy label placement for Fig. 1. Runs every frame, so it works on preallocated typed
 * arrays and allocates nothing.
 *
 * Point labels (mode 0) sit beside their dot: right first, then left (the side that last
 * worked is tried first, so labels don't flicker while the figure rotates). Cluster labels
 * (mode 1) sit centred above their anchor, else below. A label is hidden when every
 * candidate leaves the bounds or hits an already placed label, a dot, or the reserved
 * rect (the search row). Forced labels (the hot match, the hovered item) always show.
 */

export const LABEL_GAP_PX = 8
export const LABEL_PAD_PX = 2

export const MODE_POINT = 0
export const MODE_CLUSTER = 1

export interface LabelLayout {
  n: number
  /** Anchor in CSS px (NaN = not on screen). */
  x: Float32Array
  y: Float32Array
  /** Dot radius in px (0 for cluster labels). Dots with r > 0 are obstacles for others. */
  r: Float32Array
  /** Label box size in px. */
  w: Float32Array
  h: Float32Array
  mode: Uint8Array
  forced: Uint8Array
  /** Outputs: top-left of the label box, visibility and the side used (1 right/above, -1 left/below). */
  left: Float32Array
  top: Float32Array
  visible: Uint8Array
  side: Int8Array
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function allocLabels(n: number): LabelLayout {
  return {
    n,
    x: new Float32Array(n),
    y: new Float32Array(n),
    r: new Float32Array(n),
    w: new Float32Array(n),
    h: new Float32Array(n),
    mode: new Uint8Array(n),
    forced: new Uint8Array(n),
    left: new Float32Array(n),
    top: new Float32Array(n),
    visible: new Uint8Array(n),
    side: new Int8Array(n).fill(1),
  }
}

function overlaps(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  const p = LABEL_PAD_PX
  return ax < bx + bw + p && ax + aw + p > bx && ay < by + bh + p && ay + ah + p > by
}

function candidate(L: LabelLayout, i: number, side: number): void {
  const w = L.w[i]
  const h = L.h[i]
  if (L.mode[i] === MODE_CLUSTER) {
    L.left[i] = L.x[i] - w / 2
    L.top[i] = side > 0 ? L.y[i] - h - LABEL_GAP_PX : L.y[i] + LABEL_GAP_PX
  } else {
    L.left[i] = side > 0 ? L.x[i] + L.r[i] + LABEL_GAP_PX : L.x[i] - L.r[i] - LABEL_GAP_PX - w
    L.top[i] = L.y[i] - h / 2
  }
}

function fits(L: LabelLayout, i: number, width: number, height: number, reserved: Rect | null): boolean {
  const x = L.left[i]
  const y = L.top[i]
  const w = L.w[i]
  const h = L.h[i]
  if (x < 0 || y < 0 || x + w > width || y + h > height) return false
  if (reserved && overlaps(x, y, w, h, reserved.x, reserved.y, reserved.w, reserved.h)) return false
  for (let j = 0; j < L.n; j++) {
    if (j === i) continue
    // Dots of other points.
    const rj = L.r[j]
    if (rj > 0 && L.x[j] === L.x[j] && overlaps(x, y, w, h, L.x[j] - rj, L.y[j] - rj, rj * 2, rj * 2)) return false
    // Labels placed so far.
    if (L.visible[j] && overlaps(x, y, w, h, L.left[j], L.top[j], L.w[j], L.h[j])) return false
  }
  return true
}

/**
 * Place labels in `order` (most important first) inside a width x height box.
 * Writes left/top/visible/side for every label.
 */
export function layoutLabels(
  L: LabelLayout,
  order: ArrayLike<number>,
  width: number,
  height: number,
  reserved: Rect | null = null,
): void {
  L.visible.fill(0)
  for (let k = 0; k < order.length; k++) {
    const i = order[k]
    if (i < 0 || i >= L.n) continue
    // NaN check without allocation: off-screen anchors never show.
    if (L.x[i] !== L.x[i] || L.y[i] !== L.y[i]) continue
    const first = L.side[i] === -1 ? -1 : 1
    let placed = false
    for (let t = 0; t < 2 && !placed; t++) {
      const side = t === 0 ? first : -first
      candidate(L, i, side)
      if (fits(L, i, width, height, reserved)) {
        L.side[i] = side
        placed = true
      }
    }
    if (!placed && L.forced[i]) {
      // Keep forced labels inside the box on whichever side has more room.
      const side = L.mode[i] === MODE_CLUSTER ? 1 : L.x[i] + L.r[i] + LABEL_GAP_PX + L.w[i] <= width ? 1 : -1
      candidate(L, i, side)
      L.side[i] = side
      placed = true
    }
    L.visible[i] = placed ? 1 : 0
  }
}
