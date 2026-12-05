/** Screen-space picking: cheaper and more forgiving than raycasting 20k points. */

export interface ScreenPoint {
  /** CSS px from the left / top of the viewport. */
  x: number
  y: number
  /** NDC depth (-1 near .. 1 far). Points outside [-1, 1] are behind the camera or clipped. */
  depth: number
}

/**
 * Index of the point nearest to (x, y) within `radius` px, or -1.
 * Ties within 1px go to the point nearer the camera.
 */
export function pickNearest(points: readonly ScreenPoint[], x: number, y: number, radius: number): number {
  let best = -1
  let bestD = Infinity
  let bestDepth = Infinity
  const r2 = radius * radius
  points.forEach((p, i) => {
    if (!(p.depth >= -1 && p.depth <= 1)) return
    const d2 = (p.x - x) ** 2 + (p.y - y) ** 2
    if (d2 > r2) return
    const d = Math.sqrt(d2)
    if (d < bestD - 1 || (Math.abs(d - bestD) <= 1 && p.depth < bestDepth)) {
      best = i
      bestD = d
      bestDepth = p.depth
    }
  })
  return best
}

/**
 * Project a world point with a column-major 4x4 view-projection matrix (three's `elements`)
 * into CSS px for a viewport of `width` x `height`.
 */
export function projectToScreen(
  world: readonly number[],
  viewProj: ArrayLike<number>,
  width: number,
  height: number,
  out: ScreenPoint = { x: 0, y: 0, depth: 0 },
): ScreenPoint {
  const [x, y, z] = world
  const e = viewProj
  const cx = e[0] * x + e[4] * y + e[8] * z + e[12]
  const cy = e[1] * x + e[5] * y + e[9] * z + e[13]
  const cz = e[2] * x + e[6] * y + e[10] * z + e[14]
  const cw = e[3] * x + e[7] * y + e[11] * z + e[15]
  if (cw <= 0) {
    out.x = NaN
    out.y = NaN
    out.depth = Infinity
    return out
  }
  out.x = ((cx / cw) * 0.5 + 0.5) * width
  out.y = (0.5 - (cy / cw) * 0.5) * height
  out.depth = cz / cw
  return out
}
