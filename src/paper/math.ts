/**
 * Pure maths for the "print craft" layer (misregistered plates, diffusion trail, raking light).
 * No DOM here, so all of it is unit-tested in Node.
 */

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

// ---- What runs where --------------------------------------------------------------------------

export interface PaperEnv {
  reducedMotion: boolean
  /** (pointer: fine) and (hover: hover): a mouse or trackpad, not a touch screen. */
  finePointer: boolean
  hasWebGL2: boolean
  /** Windows high contrast and similar: the page is drawn in system colours, so no decoration. */
  forcedColors?: boolean
}

export interface PaperFeatures {
  /** Ink plates drifting out of register while scrolling. */
  plates: boolean
  /** Gain on the plate drift (phones get a gentler one). */
  plateGain: number
  /** Light direction CSS variables (debossed headings) following the pointer. */
  light: boolean
  /** The WebGL canvas (trail + lit grain). */
  gl: boolean
  /** Diffusion trail inside the WebGL canvas. */
  trail: boolean
}

export function paperFeatures(env: PaperEnv): PaperFeatures {
  if (env.reducedMotion || env.forcedColors) return { plates: false, plateGain: 0, light: false, gl: false, trail: false }
  const desktop = env.finePointer
  return {
    plates: true,
    plateGain: desktop ? 1 : 0.6,
    light: desktop,
    gl: desktop && env.hasWebGL2,
    trail: desktop && env.hasWebGL2,
  }
}

/** Splits heading text into words and the whitespace after them, so each word can carry its own plate. */
export function plateTokens(text: string): { word: string; space: string }[] {
  const out: { word: string; space: string }[] = []
  for (const m of text.matchAll(/(\S+)(\s*)/g)) out.push({ word: m[1], space: m[2] })
  return out
}

// ---- Misregistered plates ---------------------------------------------------------------------

/** Largest drift of the infrared plate, in CSS px. "A few px". */
export const PLATE_MAX_PX = 3
/** px of drift per px/s of scroll speed: 2500 px/s (a fast flick) reaches the maximum. */
export const PLATE_GAIN = PLATE_MAX_PX / 2500
/** The plate also slips sideways a little, as if the sheet skewed. */
export const PLATE_X_RATIO = 0.4

export interface Spring {
  pos: number
  vel: number
}

/** Where the plate wants to be for a given signed scroll velocity (px/s, positive = scrolling down). */
export function plateTarget(scrollVelocity: number, gain = 1): number {
  return clamp(scrollVelocity * PLATE_GAIN * gain, -PLATE_MAX_PX, PLATE_MAX_PX)
}

const STIFFNESS = 220
const DAMPING = 2 * Math.sqrt(STIFFNESS) * 0.62 // a touch under critical: a little overshoot, then in register

/** One semi-implicit Euler step of a damped spring towards `target`. dt in seconds (capped for tab switches). */
export function stepSpring(s: Spring, target: number, dt: number): Spring {
  const h = clamp(dt, 0, 1 / 30)
  const vel = s.vel + (STIFFNESS * (target - s.pos) - DAMPING * s.vel) * h
  return { pos: s.pos + vel * h, vel }
}

/** Close enough to rest that the loop can stop and the plates snap exactly into register. */
export function springAtRest(s: Spring, target: number, eps = 0.02): boolean {
  return Math.abs(s.pos - target) < eps && Math.abs(s.vel) < eps * 4
}

/** Scroll speed in px/s from two samples; 0 for a bad interval. */
export function scrollVelocity(dy: number, dtMs: number): number {
  return dtMs > 0 ? (dy / dtMs) * 1000 : 0
}

/** Plate translation (x, y) in px for a spring position along the scroll axis. */
export function plateOffset(pos: number): { x: number; y: number } {
  return { x: pos * PLATE_X_RATIO, y: pos }
}

// ---- Diffusion trail --------------------------------------------------------------------------

/** The trail clears in about a second: time constant of the exponential fade, in ms. */
export const TRAIL_TAU_MS = 330
/** Per-frame constant subtraction so 8-bit values reach exactly zero instead of stalling. */
export const TRAIL_FLOOR = 1.5 / 255
/** After this long without a stamp the trail is gone and the loop may stop. */
export const TRAIL_LIFE_MS = 1300

/** Multiplier applied to the trail each frame (frame-rate independent). */
export function decayFactor(dtMs: number, tauMs = TRAIL_TAU_MS): number {
  return Math.exp(-Math.max(0, dtMs) / tauMs)
}

/** How hard a pointer move stamps: nothing when crawling, full at a fast sweep. */
export function stampStrength(distPx: number, dtMs: number): number {
  if (dtMs <= 0) return 0
  const speed = (distPx / dtMs) * 1000
  if (speed < 40) return 0
  return clamp(speed / 1600, 0.15, 1)
}

export function capDpr(dpr: number, cap = 1.5): number {
  return clamp(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 1, cap)
}

/** Trail texture size: the viewport scaled so its longer side is at most `maxSide`. */
export function trailSize(w: number, h: number, maxSide = 480): { w: number; h: number } {
  const k = Math.min(1, maxSide / Math.max(w, h, 1))
  return { w: Math.max(2, Math.round(w * k)), h: Math.max(2, Math.round(h * k)) }
}

/** Whether the render loop has anything left to draw. */
export function needsFrame(nowMs: number, lastStampMs: number, lightSettled: boolean): boolean {
  return nowMs - lastStampMs < TRAIL_LIFE_MS || !lightSettled
}

// ---- Raking light -----------------------------------------------------------------------------

/** Default light: up and to the left, like a desk lamp. */
export const DEFAULT_LIGHT = { x: -0.6, y: -0.8 }

/**
 * Unit direction (screen space, y down) from the viewport centre to the pointer: where the lamp is.
 * Falls back to the default when the pointer sits on the centre.
 */
export function lightDirection(px: number, py: number, vw: number, vh: number): { x: number; y: number } {
  const dx = px - vw / 2
  const dy = py - vh / 2
  const len = Math.hypot(dx, dy)
  if (len < 1e-3) return { ...DEFAULT_LIGHT }
  return { x: dx / len, y: dy / len }
}

/** Ease one value towards a target; returns the new value. k is the per-second rate. */
export function easeTo(cur: number, target: number, dtMs: number, k = 9): number {
  const a = 1 - Math.exp((-k * Math.max(0, dtMs)) / 1000)
  return cur + (target - cur) * a
}

// ---- Paper fibre height map -------------------------------------------------------------------

/** Small seeded PRNG (mulberry32) so the texture is the same every visit. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A tiling height map (size x size, 0..255): fine pixel noise, a wrapped blur for body, and short
 * wrapped strokes for fibres. Tiles seamlessly because every operation wraps.
 */
export function fibreHeight(size: number, seed = 7): Uint8Array {
  const rand = rng(seed)
  const n = size * size
  const h = new Float32Array(n)
  for (let i = 0; i < n; i++) h[i] = rand()
  // Wrapped 3x3 blur.
  const b = new Float32Array(n)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) s += h[((y + j + size) % size) * size + ((x + i + size) % size)]
      }
      b[y * size + x] = s / 9
    }
  }
  // Fibres: short random strokes that raise the height slightly, wrapped at the edges.
  const strokes = Math.round(size * 1.6)
  for (let k = 0; k < strokes; k++) {
    let x = rand() * size
    let y = rand() * size
    const ang = rand() * Math.PI * 2
    const len = 6 + rand() * 18
    const dx = Math.cos(ang)
    const dy = Math.sin(ang)
    const amt = 0.12 + rand() * 0.12
    for (let t = 0; t < len; t++) {
      const ix = ((Math.round(x) % size) + size) % size
      const iy = ((Math.round(y) % size) + size) % size
      b[iy * size + ix] += amt
      x += dx
      y += dy
    }
  }
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < n; i++) {
    if (b[i] < lo) lo = b[i]
    if (b[i] > hi) hi = b[i]
  }
  const out = new Uint8Array(n)
  const span = hi - lo || 1
  for (let i = 0; i < n; i++) out[i] = Math.round(((b[i] - lo) / span) * 255)
  return out
}
