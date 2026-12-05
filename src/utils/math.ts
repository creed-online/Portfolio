/** Small, pure math helpers shared by the engine, scroll and UI code. */

export function clamp(value: number, min = 0, max = 1): number {
  return value < min ? min : value > max ? max : value
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Map `value` from [inMin, inMax] to [outMin, outMax]. Clamped unless `clamped` is false. */
export function mapRange(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
  clamped = true,
): number {
  if (inMax === inMin) return outMin
  let t = (value - inMin) / (inMax - inMin)
  if (clamped) t = clamp(t)
  return lerp(outMin, outMax, t)
}

/** Hermite smoothstep, identical to GLSL `smoothstep`. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1
  const t = clamp((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

export function easeOutCubic(t: number): number {
  const x = clamp(t)
  return 1 - Math.pow(1 - x, 3)
}

/**
 * Frame-rate independent exponential smoothing toward `target`.
 * `lambda` is the decay rate per second (higher = snappier).
 */
export function damp(current: number, target: number, lambda: number, delta: number): number {
  if (lambda <= 0 || delta <= 0) return current
  return target + (current - target) * Math.exp(-lambda * delta)
}
