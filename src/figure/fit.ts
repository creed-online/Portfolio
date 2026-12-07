/**
 * Where the [-1, 1] UMAP box lands inside the plot. The SVG fallback and the WebGL front
 * view share these margins, so both render the same layout.
 */

/** Fractions of the plot left clear on each side (room for labels and the search row). */
export interface Margins {
  left: number
  right: number
  top: number
  bottom: number
}

export const MARGINS: Margins = { left: 0.07, right: 0.15, top: 0.15, bottom: 0.08 }

/** position (x right, y up) -> percentage coordinates inside the plot (y down). */
export function fallbackCoords(
  position: readonly number[],
  m: Margins = MARGINS,
  out: { x: number; y: number } = { x: 0, y: 0 },
): { x: number; y: number } {
  const cx = Math.min(1, Math.max(-1, position[0]))
  const cy = Math.min(1, Math.max(-1, position[1]))
  out.x = (m.left + ((cx + 1) / 2) * (1 - m.left - m.right)) * 100
  out.y = (m.top + ((1 - cy) / 2) * (1 - m.top - m.bottom)) * 100
  return out
}

export interface WorldFit {
  /** World units per unit of position, per axis. */
  sx: number
  sy: number
  sz: number
  /** Offset of the cloud centre from the view axis (world units, at z = 0). */
  ox: number
  oy: number
}

/**
 * Anisotropic scale + offset so that, seen head-on from `distance` with a vertical fov of
 * `fovDeg`, position [-1, 1] fills the plot minus the margins (the same box as
 * fallbackCoords). Depth uses the smaller of the two in-plane scales.
 */
export function worldFit(aspect: number, fovDeg: number, distance: number, m: Margins = MARGINS): WorldFit {
  const H = Math.tan(((fovDeg * Math.PI) / 180) / 2) * distance
  const W = H * Math.max(aspect, 1e-6)
  const sx = W * (1 - m.left - m.right)
  const sy = H * (1 - m.top - m.bottom)
  return { sx, sy, sz: Math.min(sx, sy), ox: W * (m.left - m.right), oy: H * (m.bottom - m.top) }
}

/**
 * Camera distance multiplier (>= 1) that keeps every point inside the front-view box while
 * the cloud is rotated. `world` holds x, y, z triplets (rotated, offset applied, camera on
 * +z at `distance` looking at the origin). For a point at (x, z) the projected x on the
 * z = 0 plane is x * D / (D f - z); requiring it to stay within the bound on its side gives
 * f >= (z + D x / bound) / D. Same for y.
 */
export function fitDistanceFactor(world: ArrayLike<number>, count: number, fit: WorldFit, distance: number): number {
  const xl = fit.ox - fit.sx
  const xr = fit.ox + fit.sx
  const yb = fit.oy - fit.sy
  const yt = fit.oy + fit.sy
  let f = 1
  for (let i = 0; i < count; i++) {
    const x = world[i * 3]
    const y = world[i * 3 + 1]
    const z = world[i * 3 + 2]
    const bx = x >= 0 ? xr : xl
    const by = y >= 0 ? yt : yb
    if (bx !== 0) f = Math.max(f, (z + (distance * x) / bx) / distance)
    if (by !== 0) f = Math.max(f, (z + (distance * y) / by) / distance)
  }
  return f
}

/** Largest stretch spreadFactors will apply on an axis (keeps a near-flat cloud from blowing up). */
export const MAX_SPREAD = 3

/**
 * Per-axis factors that stretch x and y of `points` so the furthest point on each axis sits at
 * `fill` of the [-1, 1] box. Depth (z) is left alone. Capped at MAX_SPREAD, never below 1.
 */
export function spreadFactors(points: readonly (readonly number[])[], fill = 0.95): [number, number] {
  let mx = 0
  let my = 0
  for (const p of points) {
    mx = Math.max(mx, Math.abs(p[0]))
    my = Math.max(my, Math.abs(p[1]))
  }
  const f = (m: number) => (m > 0 ? Math.min(MAX_SPREAD, Math.max(1, fill / m)) : 1)
  return [f(mx), f(my)]
}

/** `p` with x and y multiplied by `s` (a new array). */
export function spreadPosition(p: readonly number[], s: readonly [number, number]): [number, number, number] {
  return [p[0] * s[0], p[1] * s[1], p[2] ?? 0]
}
