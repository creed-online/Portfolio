// Depth relief and parallax tilt maths for the hero portrait. Pure: no DOM, no three.js.
// Units: z is in frame-width fractions (the same unit the shader's perspective uses).
// Rotation convention (matches shaders.ts): the relief's normal turns toward the pointer, so
// with the pointer on the right the right side recedes a little and the left side comes forward.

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

export const FLAT: Tilt = { x: 0, y: 0 }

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

/** Target tilt from DeviceOrientation (gamma: left/right, beta: front/back), clamped. */
export function tiltFromOrientation(beta: number | null, gamma: number | null, maxDeg: number = TILT.maxDeg): Tilt {
  if (beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return { x: 0, y: 0 }
  const nx = clamp(gamma / TILT.orientRange, -1, 1)
  const ny = clamp((beta - TILT.orientRest) / TILT.orientRange, -1, 1)
  return { x: -ny * rad(maxDeg), y: nx * rad(maxDeg) }
}

/** One frame of exponential easing; frame-rate independent. dt in ms. */
export function easeTilt(cur: Tilt, target: Tilt, dtMs: number, tauMs: number = TILT.tauMs): Tilt {
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs)
  return { x: cur.x + (target.x - cur.x) * k, y: cur.y + (target.y - cur.y) * k }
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
 * Extra rotation (radians about y) of the dot relief during the fly-in / scrub (dots only), so the noise cloud reads as a volume
 * turning into place. 0 at p = 1 and under reduced motion.
 */
export function flySwing(p: number, enabled: boolean): number {
  if (!enabled) return 0
  const k = 1 - clamp01(p)
  return 0.5 * k * k * k
}
