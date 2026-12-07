// Depth relief and parallax tilt maths for the hero portrait. Pure: no DOM, no three.js.
// Units: z is in frame-width fractions (the same unit the shader's perspective uses).
// Rotation convention (matches shaders.ts): the relief's normal turns toward the pointer, so
// with the pointer on the right the right side recedes a little and the left side comes forward.

/** Progress from which the relief and the swing are gone: dots sit exactly on their targets. */
export const RELIEF_GONE_AT = 0.7

export const RELIEF = {
  /** Total front-to-back depth of the relief, in frame widths: shallow on purpose. */
  depth: 0.22,
} as const

export const TILT = {
  /** Largest tilt in degrees. */
  maxDeg: 6,
  /** Smoothing time constant in ms (exponential ease toward the target). */
  tauMs: 170,
  /** Device-orientation degrees that map to a full tilt. */
  orientRange: 25,
  /** Phone held at roughly this beta (degrees from flat) counts as neutral. */
  orientRest: 50,
} as const

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const clamp01 = (v: number) => clamp(v, 0, 1)
const rad = (d: number) => (d * Math.PI) / 180

/** Brightness 0..1 of a dot from its halftone level (0-15). Eased so mid tones keep detail. */
export function levelBrightness(lvl: number): number {
  const k = clamp01(lvl / 15)
  return k * k * (3 - 2 * k)
}

/** z of a dot: bigger/brighter is nearer (+), smaller/darker is further (-). Centred on 0. */
export function dotDepth(lvl: number): number {
  return (levelBrightness(lvl) - 0.5) * RELIEF.depth
}

/** Same, from a dot diameter and the largest diameter (what the DotGrid carries). */
export function depthFromSize(size: number, maxSize: number): number {
  if (!(maxSize > 0)) return 0
  const k = clamp01(size / maxSize)
  return (k * k * (3 - 2 * k) - 0.5) * RELIEF.depth
}

export interface Tilt {
  /** Rotation about the x axis, radians. */
  x: number
  /** Rotation about the y axis, radians. */
  y: number
}

export const FLAT: Tilt = Object.freeze({ x: 0, y: 0 })

/** Whether tilt (and the fly-in swing) run at all. */
export function tiltEnabled(reducedMotion: boolean, live: boolean): boolean {
  return live && !reducedMotion
}

/**
 * Target tilt from a normalised pointer position (0..1 across the hero, centre = 0.5).
 * Clamped, so a pointer outside the section can't over-rotate.
 */
export function tiltFromPointer(nx01: number, ny01: number, maxDeg: number = TILT.maxDeg): Tilt {
  if (!Number.isFinite(nx01) || !Number.isFinite(ny01)) return { x: 0, y: 0 }
  const nx = clamp((nx01 - 0.5) * 2, -1, 1)
  const ny = clamp((ny01 - 0.5) * 2, -1, 1)
  return { x: -ny * rad(maxDeg), y: nx * rad(maxDeg) }
}

/**
 * Target tilt from DeviceOrientation (gamma: left/right, beta: front/back), clamped. `angle` is
 * screen.orientation.angle: in landscape the sensor axes swap relative to the screen. Neutral is
 * a phone held upright at about TILT.orientRest degrees of beta (portrait); landscape is
 * measured from flat. Approximate by design: it only has to feel right for a few degrees.
 */
export function tiltFromOrientation(
  beta: number | null,
  gamma: number | null,
  angle = 0,
  maxDeg: number = TILT.maxDeg,
): Tilt {
  if (beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return { x: 0, y: 0 }
  const a = ((Math.round(angle / 90) * 90) % 360 + 360) % 360
  let h: number // screen-horizontal lean, degrees
  let v: number // screen-vertical lean, degrees
  if (a === 90) {
    h = beta
    v = -gamma
  } else if (a === 270) {
    h = -beta
    v = gamma
  } else if (a === 180) {
    h = -gamma
    v = -(beta - TILT.orientRest)
  } else {
    h = gamma
    v = beta - TILT.orientRest
  }
  const nx = clamp(h / TILT.orientRange, -1, 1)
  const ny = clamp(v / TILT.orientRange, -1, 1)
  return { x: -ny * rad(maxDeg), y: nx * rad(maxDeg) }
}

/** Smallest change (degrees) of the orientation target worth acting on: filters sensor jitter. */
export const ORIENT_DEADBAND_DEG = 0.2

/**
 * Gating for a deviceorientation reading. Returns the new target, or null to ignore the event:
 * not visible, null readings (desktop Chrome fires one empty event), or a change inside the
 * deadband (so the tilt loop can settle).
 */
export function nextOrientationTarget(
  current: Tilt,
  beta: number | null,
  gamma: number | null,
  angle: number,
  visible: boolean,
): Tilt | null {
  if (!visible || beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return null
  const next = tiltFromOrientation(beta, gamma, angle)
  const dead = rad(ORIENT_DEADBAND_DEG)
  if (Math.abs(next.x - current.x) < dead && Math.abs(next.y - current.y) < dead) return null
  return next
}

/** One frame of exponential easing, written into `cur` (no allocation). dt in ms. */
export function easeTiltInPlace(cur: Tilt, target: Tilt, dtMs: number, tauMs: number = TILT.tauMs): Tilt {
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs)
  const c = cur as { x: number; y: number }
  c.x += (target.x - c.x) * k
  c.y += (target.y - c.y) * k
  return cur
}

/** Pure version of the above: frame-rate independent, returns a new tilt. */
export function easeTilt(cur: Tilt, target: Tilt, dtMs: number, tauMs: number = TILT.tauMs): Tilt {
  return easeTiltInPlace({ x: cur.x, y: cur.y }, target, dtMs, tauMs)
}

/** True once the tilt has settled on the target (stop the loop). */
export function tiltSettled(cur: Tilt, target: Tilt, eps = 1e-4): boolean {
  return Math.abs(cur.x - target.x) < eps && Math.abs(cur.y - target.y) < eps
}

export const CARD = {
  /** CSS perspective distance in px. */
  perspective: 900,
  /** Shadow offset in px at full tilt, opposite the tilt. */
  shadowShift: 14,
  shadowBlur: 22,
  shadowAlpha: 0.2,
} as const

/** CSS transform for the whole frame. */
export function cardTransform(t: Tilt): string {
  const d = (r: number) => ((r * 180) / Math.PI).toFixed(3)
  return `perspective(${CARD.perspective}px) rotateX(${d(t.x)}deg) rotateY(${d(t.y)}deg)`
}

/**
 * Soft ink shadow that lifts the card: it falls away from the side coming toward the pointer
 * (opposite the tilt) and grows with the tilt. Restrained: low alpha, ink not black.
 */
export function cardShadow(t: Tilt, maxDeg: number = TILT.maxDeg): string {
  const m = rad(maxDeg)
  const nx = clamp(t.y / m, -1, 1)
  const ny = clamp(-t.x / m, -1, 1)
  const k = Math.min(1, Math.hypot(nx, ny))
  const x = -nx * CARD.shadowShift
  const y = -ny * CARD.shadowShift + 4 * k
  return `${x.toFixed(1)}px ${y.toFixed(1)}px ${CARD.shadowBlur}px rgba(18,18,18,${(CARD.shadowAlpha * k).toFixed(3)})`
}

/**
 * Extra rotation (radians about y) of the dot relief during the fly-in / scrub (dots only); 0 from RELIEF_GONE_AT on, so the noise cloud reads as a volume
 * turning into place. 0 at p = 1 and under reduced motion.
 */
export function flySwing(p: number, enabled: boolean): number {
  if (!enabled) return 0
  const k = clamp01(1 - clamp01(p) / RELIEF_GONE_AT)
  return 0.5 * k * k * k
}

/**
 * Scale of the relief z over progress: 1 at noise, 0 from p = 0.7 on, so landed dots sit exactly
 * on their grid targets (flat) when the crisp image fades in. 0 when motion is off.
 */
export function reliefScale(p: number, enabled: boolean): number {
  if (!enabled) return 0
  return clamp01(1 - clamp01(p) / RELIEF_GONE_AT)
}

/**
 * TS mirror of the vertex shader's projection (rotation about the frame centre, then
 * perspective). x, y in frame fractions, z in frame widths. Used to test where dots land.
 */
export function project(
  x: number,
  y: number,
  z: number,
  rot: { x: number; y: number },
  aspect: number,
  focal: number,
): { x: number; y: number; scale: number } {
  let vx = x - 0.5
  let vy = (y - 0.5) / aspect
  let vz = z
  const cx = Math.cos(rot.x), sx = Math.sin(rot.x), cy = Math.cos(rot.y), sy = Math.sin(rot.y)
  ;[vy, vz] = [vy * cx - vz * sx, vy * sx + vz * cx]
  ;[vx, vz] = [vx * cy + vz * sy, -vx * sy + vz * cy]
  const scale = focal / (focal - vz)
  return { x: 0.5 + vx * scale, y: 0.5 + vy * aspect * scale, scale }
}

export interface PointerLike {
  target: unknown
  clientX: number
  clientY: number
  offsetX: number
  offsetY: number
}

/**
 * Pointer position in the button's layout px that stays correct while the frame is CSS-tilted.
 * offsetX/Y are in the target's own coordinates, so use them when the target is the button;
 * otherwise fall back to `rectMaths` (getBoundingClientRect based, only exact when flat).
 */
export function pointerLocal(
  e: PointerLike,
  button: unknown,
  rectMaths: (e: PointerLike) => { x: number; y: number },
): { x: number; y: number } {
  if (e.target === button && Number.isFinite(e.offsetX) && Number.isFinite(e.offsetY)) {
    return { x: e.offsetX, y: e.offsetY }
  }
  return rectMaths(e)
}
