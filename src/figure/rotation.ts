/** Rotation and framing math for Fig. 1. Plain numbers so it is easy to test. */

export const DEG = Math.PI / 180
export const MAX_YAW = 35 * DEG
export const MAX_PITCH = 20 * DEG
/** Idle sway amplitude and period. */
export const SWAY_AMPLITUDE = 4 * DEG
export const SWAY_PERIOD_S = 14
/** Radians of rotation per CSS px dragged. */
export const DRAG_RAD_PER_PX = 0.006

export interface Rotation {
  yaw: number
  pitch: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Clamp into ±MAX_YAW / ±MAX_PITCH. Writes into `out` (defaults to the input). */
export function clampRotation(r: Rotation, out: Rotation = r): Rotation {
  out.yaw = clamp(r.yaw, -MAX_YAW, MAX_YAW)
  out.pitch = clamp(r.pitch, -MAX_PITCH, MAX_PITCH)
  return out
}

/**
 * Frame-rate independent exponential approach of `current` to `target`.
 * `lambda` is the rate in 1/s (bigger = snappier); dt in seconds.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  if (!(dt > 0)) return current
  return target + (current - target) * Math.exp(-lambda * dt)
}

/** Target rotation after a drag of (dx, dy) CSS px from `start`, clamped. */
export function dragRotation(start: Rotation, dx: number, dy: number, out: Rotation): Rotation {
  out.yaw = start.yaw + dx * DRAG_RAD_PER_PX
  out.pitch = start.pitch + dy * DRAG_RAD_PER_PX
  return clampRotation(out)
}

/**
 * Idle sway offset (yaw) at time `t` seconds. `weight` (0..1) fades it in/out so it never
 * jumps when the visitor stops or starts interacting.
 */
export function swayYaw(t: number, weight: number): number {
  return SWAY_AMPLITUDE * clamp(weight, 0, 1) * Math.sin((2 * Math.PI * t) / SWAY_PERIOD_S)
}

/**
 * Rotation that turns the point `p` (group-local, already scaled) towards the camera,
 * clamped. three's default Euler order 'XYZ' applies yaw (y) first, then pitch (x):
 * yaw = atan2(-x, z) would put p on the x = 0 plane; pitch = atan2(y, z') then would put
 * it on the view axis. Both are clamped, so in practice the point swings forward and
 * towards the middle of the plot as far as the limits allow.
 */
export function rotationToward(p: readonly number[], out: Rotation = { yaw: 0, pitch: 0 }): Rotation {
  const [x, y, z] = p
  out.yaw = clamp(Math.atan2(-x, z), -MAX_YAW, MAX_YAW)
  const zAfterYaw = -x * Math.sin(out.yaw) + z * Math.cos(out.yaw)
  out.pitch = clamp(Math.atan2(y, zAfterYaw), -MAX_PITCH, MAX_PITCH)
  return out
}
