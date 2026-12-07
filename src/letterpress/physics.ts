/**
 * Tiny deterministic 2D physics for the footer's lead type. Each sort (a block of type) is a
 * rigid body that can move and tilt around its set position, and is pulled back home by
 * underdamped springs, so a knocked letter wobbles, may tip well over, then settles.
 * Pure maths, no DOM: the mount drives it with a fixed time step.
 */

export interface Sort {
  /** Block size in px. */
  w: number
  h: number
  /** Offset from the set position (px) and tilt (radians). */
  x: number
  y: number
  a: number
  vx: number
  vy: number
  va: number
  /** Heavier sorts move less. */
  mass: number
  /** Moment of inertia (rectangle about its centre, per unit mass). */
  inertia: number
}

export const STEP = 1 / 120
const K_POS = 70
const C_POS = 8
const K_ANG = 60
const C_ANG = 6
const MAX_V = 900
const MAX_W = 14
const MAX_ANGLE = 2.4
const REST_POS = 0.1
const REST_ANG = 0.004
const REST_VEL = 0.05

export function createSort(w: number, h: number): Sort {
  const s: Sort = { w, h, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, mass: 1, inertia: 1 }
  resize(s, w, h)
  return s
}

/** New block size (e.g. after a web font swaps in): mass and inertia follow. */
export function resize(s: Sort, w: number, h: number): void {
  s.w = w
  s.h = h
  s.mass = Math.max(0.2, (w * h) / 2500)
  s.inertia = (w * w + h * h) / 12
}

/** Mount guard: true the first time for a dataset-like object, false after. */
export function claimMount(dataset: { letterpress?: string }): boolean {
  if (dataset.letterpress !== undefined) return false
  dataset.letterpress = '1'
  return true
}

export function isSettled(s: Sort): boolean {
  return (
    Math.abs(s.x) < REST_POS &&
    Math.abs(s.y) < REST_POS &&
    Math.abs(s.a) < REST_ANG &&
    Math.abs(s.vx) < REST_VEL &&
    Math.abs(s.vy) < REST_VEL &&
    Math.abs(s.va) < REST_VEL / 10
  )
}

/** One semi-implicit Euler step of dt seconds. Returns true while the sort is still moving. */
export function step(s: Sort, dt: number = STEP): boolean {
  if (isSettled(s)) {
    s.x = s.y = s.a = s.vx = s.vy = s.va = 0
    return false
  }
  s.vx += (-K_POS * s.x - C_POS * s.vx) * dt
  s.vy += (-K_POS * s.y - C_POS * s.vy) * dt
  s.va += (-K_ANG * s.a - C_ANG * s.va) * dt
  s.x += s.vx * dt
  s.y += s.vy * dt
  s.a += s.va * dt
  if (s.a > MAX_ANGLE) s.a = MAX_ANGLE
  else if (s.a < -MAX_ANGLE) s.a = -MAX_ANGLE
  return true
}

const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v))

/**
 * A pointer at (px, py) moving at (pvx, pvy) px/s knocks a sort whose home centre is (cx, cy).
 * Within `radius`, the sort gets an impulse along the pointer's motion plus a push away from it,
 * scaled by 1/mass; the off-centre hit also spins it. Returns true if it was hit.
 */
export function nudge(s: Sort, cx: number, cy: number, px: number, py: number, pvx: number, pvy: number, radius: number): boolean {
  const bx = cx + s.x
  const by = cy + s.y
  const dx = bx - px
  const dy = by - py
  const dist = Math.hypot(dx, dy)
  if (dist >= radius) return false
  const speed = Math.hypot(pvx, pvy)
  if (speed < 20) return false
  const falloff = 1 - dist / radius
  const nx = dist > 1e-6 ? dx / dist : 0
  const ny = dist > 1e-6 ? dy / dist : -1
  // Mostly the pointer's own direction, with some push outwards.
  const ix = (pvx * 0.5 + nx * speed * 0.35) * falloff
  const iy = (pvy * 0.5 + ny * speed * 0.35) * falloff
  const k = 1 / s.mass
  s.vx = clamp(s.vx + ix * k, MAX_V)
  s.vy = clamp(s.vy + iy * k, MAX_V)
  // Torque: lever arm from the centre to the hit point crossed with the impulse.
  const rx = px - bx
  const ry = py - by
  const torque = rx * iy - ry * ix
  s.va = clamp(s.va + (torque / (s.inertia * s.mass)) * 60, MAX_W)
  return true
}

/** 0..1: how visible the lead block should be, from displacement and speed. Zero at rest. */
export function blockVisibility(s: Sort): number {
  const disp = Math.hypot(s.x, s.y) / 6 + Math.abs(s.a) * 3
  const speed = Math.hypot(s.vx, s.vy) / 250 + Math.abs(s.va) / 4
  return Math.min(1, Math.max(disp, speed))
}
