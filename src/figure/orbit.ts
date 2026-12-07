/**
 * 3D orbit, depth-cue and flatten maths for Fig. 1. Plain numbers, no DOM, so it can be
 * tested in Node. (rotation.ts keeps the clamped front-view maths of the flattened map.)
 */
import { DEG, type Rotation } from './rotation'

/** Pitch limit while the figure is 3D. Yaw is unlimited. */
export const MAX_PITCH_3D = 60 * DEG
/** The pose "Back to 3D" settles on: turned and tilted enough that depth reads at once. */
export const POSE_3D: Readonly<Rotation> = { yaw: 28 * DEG, pitch: 14 * DEG }
/** Flatten / unflatten duration (s). */
export const FLATTEN_S = 0.8
/** Inertia: angular velocity decays as exp(-INERTIA_DECAY * t); below INERTIA_STOP rad/s it stops. */
export const INERTIA_DECAY = 3.2
export const INERTIA_STOP = 0.02
/** A drag that paused this long before release carries no momentum. */
export const INERTIA_STALE_MS = 90
/** Fastest spin a release can start (rad/s). */
export const MAX_SPIN = 6

const TAU = Math.PI * 2
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Angle wrapped into (-π, π]. */
export function wrapAngle(a: number): number {
  let r = a % TAU
  if (r > Math.PI) r -= TAU
  else if (r <= -Math.PI) r += TAU
  return r
}

export const clampPitch3D = (p: number) => clamp(p, -MAX_PITCH_3D, MAX_PITCH_3D)

/** Free-orbit drag from `start`: unlimited yaw, pitch clamped to ±60°. */
export function orbitDrag(start: Rotation, dx: number, dy: number, radPerPx: number, out: Rotation): Rotation {
  out.yaw = start.yaw + dx * radPerPx
  out.pitch = clampPitch3D(start.pitch + dy * radPerPx)
  return out
}

/** Smooth a measured angular velocity (rad/s) with a new sample of `dAngle` over `dt` s. */
export function trackVelocity(prev: number, dAngle: number, dt: number): number {
  if (!(dt > 0)) return prev
  return clamp(lerp(prev, dAngle / dt, 0.4), -MAX_SPIN, MAX_SPIN)
}

/** Velocity to coast on at release: zero if the pointer had stopped or motion is reduced. */
export function releaseVelocity(vel: number, msSinceLastMove: number, reduced: boolean): number {
  if (reduced || msSinceLastMove > INERTIA_STALE_MS) return 0
  return Math.abs(vel) < INERTIA_STOP ? 0 : vel
}

/** One inertia step: new angle and new velocity (exponential damping, frame-rate independent). */
export function inertiaStep(angle: number, vel: number, dt: number, out: { angle: number; vel: number } = { angle: 0, vel: 0 }): { angle: number; vel: number } {
  if (!(dt > 0) || vel === 0) {
    out.angle = angle
    out.vel = vel
    return out
  }
  const v = vel * Math.exp(-INERTIA_DECAY * dt)
  // Integral of v0 * exp(-k t) over dt, so the distance doesn't depend on the frame rate.
  const a = angle + (vel - v) / INERTIA_DECAY
  out.angle = a
  out.vel = Math.abs(v) < INERTIA_STOP ? 0 : v
  return out
}

/**
 * Orbit rotation that brings the point `p` (group-local, scaled) to face the camera.
 * Yaw takes the shortest way round from `currentYaw`; pitch is clamped to ±60°.
 */
export function orbitToward(p: readonly number[], currentYaw: number, out: Rotation = { yaw: 0, pitch: 0 }): Rotation {
  const [x, y, z] = p
  const yaw = Math.atan2(-x, z)
  out.yaw = currentYaw + wrapAngle(yaw - currentYaw)
  const zAfterYaw = -x * Math.sin(yaw) + z * Math.cos(yaw)
  out.pitch = clampPitch3D(Math.atan2(y, zAfterYaw))
  return out
}

/** Nearest equivalent of angle 0 (a multiple of 2π) so a full-spin yaw flattens the short way. */
export function nearestTurn(yaw: number): number {
  return yaw - wrapAngle(yaw)
}

export const easeInOutCubic = (t: number): number => {
  const x = clamp(t, 0, 1)
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
}

export interface Pose {
  yaw: number
  pitch: number
  /** 1 = full 3D, 0 = flat. */
  depth: number
}

/** The pose a flatten / unflatten animation shows `elapsedS` seconds in (eased). */
export function flattenPose(from: Pose, to: Pose, elapsedS: number, durationS = FLATTEN_S, out: Pose = { yaw: 0, pitch: 0, depth: 0 }): Pose {
  const e = durationS > 0 ? easeInOutCubic(elapsedS / durationS) : 1
  out.yaw = lerp(from.yaw, to.yaw, e)
  out.pitch = lerp(from.pitch, to.pitch, e)
  out.depth = lerp(from.depth, to.depth, e)
  return out
}

/** Smallest dot scale and opacity at the far side of the cloud (full 3D). */
export const FAR_SCALE = 0.66
export const FAR_ALPHA = 0.38
/** Labels fainter than this (and not forced) are dropped. */
export const LABEL_MIN_FADE = 0.45

/** 0 (nearest) .. 1 (farthest) from a view-space distance and the cloud's nearest / farthest distances. */
export function depthNorm(dist: number, near: number, far: number): number {
  const range = far - near
  return range > 1e-6 ? clamp((dist - near) / range, 0, 1) : 0
}

/** Size scale and opacity factor for depth `t` (0..1); `amount` (0..1) is how 3D the view is. */
export function depthFade(t: number, amount: number, out: { scale: number; alpha: number } = { scale: 1, alpha: 1 }): { scale: number; alpha: number } {
  const k = clamp(t, 0, 1) * clamp(amount, 0, 1)
  out.scale = 1 - (1 - FAR_SCALE) * k
  out.alpha = 1 - (1 - FAR_ALPHA) * k
  return out
}

/**
 * Label placement order for a rotated 3D view: `order` (most important first), but nearer
 * labels move up so far ones yield. Forced labels keep the front. Writes into `out`
 * (same length as `order`) and allocates nothing.
 */
export function depthOrder(
  order: ArrayLike<number>,
  fade: ArrayLike<number>,
  forced: ArrayLike<number>,
  strength: number,
  out: number[],
): number[] {
  out.length = order.length
  if (keys.length < order.length) keys = new Float64Array(order.length)
  for (let k = 0; k < order.length; k++) {
    const idx = order[k]
    out[k] = idx
    keys[k] = forced[idx] ? -Infinity : k - strength * (fade[idx] ?? 1)
  }
  // Insertion sort on the keys (stable), moving both arrays together.
  for (let a = 1; a < out.length; a++) {
    const v = out[a]
    const kv = keys[a]
    let b = a - 1
    while (b >= 0 && keys[b] > kv) {
      out[b + 1] = out[b]
      keys[b + 1] = keys[b]
      b--
    }
    out[b + 1] = v
    keys[b + 1] = kv
  }
  return out
}

let keys = new Float64Array(64)

/** Where one box edge sits on screen: its midpoint, its direction (towards +axis) and the way out from the box. */
export interface EdgeAnchor {
  x: number
  y: number
  dx: number
  dy: number
  ox: number
  oy: number
}

export interface EdgePose {
  x: number
  y: number
  /** Rotation in degrees, kept upright: text never runs upside down. */
  deg: number
  /** The edge points against the reading direction, so the arrow should read "←". */
  flipped: boolean
}

/**
 * Position and rotation for an axis label riding a box edge: `offsetPx` outside the edge's
 * midpoint, turned to run along it. Returns false (and leaves `out`) when the edge is not on screen.
 */
export function edgeLabelPose(a: EdgeAnchor, offsetPx: number, out: EdgePose): boolean {
  if (!(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.dx) && Number.isFinite(a.dy))) return false
  const len = Math.hypot(a.dx, a.dy)
  if (len < 1) return false // seen end-on: no direction to follow
  let deg = (Math.atan2(a.dy, a.dx) * 180) / Math.PI
  // Bias so an exactly vertical edge (front view) reads bottom to top.
  const flipped = deg >= 88 || deg < -92
  if (flipped) deg += deg >= 88 ? -180 : 180
  const olen = Math.hypot(a.ox, a.oy)
  const ox = olen > 1e-6 ? a.ox / olen : 0
  const oy = olen > 1e-6 ? a.oy / olen : 1
  out.x = a.x + ox * offsetPx
  out.y = a.y + oy * offsetPx
  out.deg = deg
  out.flipped = flipped
  return true
}

/** Whether a label survives the depth cue: forced labels (hot, hovered, picked) always do; others need enough fade. */
export function labelDepthVisible(fade: number, forced: boolean, cues: boolean): boolean {
  return !cues || forced || fade >= LABEL_MIN_FADE
}

/**
 * Axis-aligned bounds, in place, of a `w` x `h` box centred on (cx, cy) and turned by `deg`.
 * Used to keep placed labels off a rotated axis label.
 */
export function rotatedRect(cx: number, cy: number, w: number, h: number, deg: number, out: { x: number; y: number; w: number; h: number }): void {
  const r = (deg * Math.PI) / 180
  const c = Math.abs(Math.cos(r))
  const s = Math.abs(Math.sin(r))
  out.w = w * c + h * s
  out.h = w * s + h * c
  out.x = cx - out.w / 2
  out.y = cy - out.h / 2
}
