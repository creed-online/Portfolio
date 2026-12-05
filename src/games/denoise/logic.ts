// "Denoise me": pure logic for the hero-name easter egg (no DOM, so it runs in vitest's node env).
// The runtime in ./game.ts owns the canvas, pointer and timers and calls into these helpers.

/** Game length. t counts from T_MAX down to 0 over this many milliseconds. */
export const DURATION_MS = 20_000
export const T_MAX = 1000
/** A dot counts as signal when it is within this many CSS pixels of its target. */
export const HOME_EPS = 2
export const BEST_KEY = 'vks.denoise.best'
export const MIN_DOTS = 600
export const MAX_DOTS = 1200

/** Small, fast seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** How many dots to aim for in a w x h (CSS px) name box: more for a bigger name. */
export function desiredDotCount(w: number, h: number): number {
  const n = Math.round((Math.max(0, w) * Math.max(0, h)) / 220)
  return Math.min(MAX_DOTS, Math.max(MIN_DOTS, n))
}

export interface Targets {
  /** Interleaved x, y in CSS px (length 2 * count). */
  xy: Float32Array
  count: number
  /** Grid spacing used, in CSS px. Dot size follows it. */
  step: number
}

function gridPass(rgba: ArrayLike<number>, w: number, h: number, step: number, threshold: number, out: number[] | null): number {
  let n = 0
  let row = 0
  for (let y = step / 2; y < h; y += step, row++) {
    const yi = Math.floor(y) * w
    for (let x = step / 2 + (row & 1 ? step / 2 : 0); x < w; x += step) {
      if (rgba[(yi + Math.floor(x)) * 4 + 3] >= threshold) {
        n++
        if (out) out.push(x, y)
      }
    }
  }
  return n
}

/**
 * Samples dot targets from a rasterised name: an RGBA bitmap (w x h) whose opaque pixels are
 * the glyphs. Uses a hex-offset grid whose spacing is tuned so the count lands near `desired`.
 * Deterministic for the same input.
 */
export function sampleTargets(rgba: ArrayLike<number>, w: number, h: number, desired: number, threshold = 128): Targets {
  let dark = 0
  for (let i = 3; i < w * h * 4; i += 4) if (rgba[i] >= threshold) dark++
  if (dark === 0 || desired <= 0) return { xy: new Float32Array(0), count: 0, step: 0 }
  let step = Math.max(1, Math.sqrt(dark / desired))
  for (let i = 0; i < 8; i++) {
    const n = gridPass(rgba, w, h, step, threshold, null)
    if (n === 0) {
      step = Math.max(1, step * 0.8)
      continue
    }
    const ratio = n / desired
    if (ratio > 0.92 && ratio < 1.08) break
    const next = Math.max(1, step * Math.sqrt(ratio))
    if (next === step) break
    step = next
  }
  const pts: number[] = []
  gridPass(rgba, w, h, step, threshold, pts)
  return { xy: Float32Array.from(pts), count: pts.length / 2, step }
}

/** Seeded burst: writes n interleaved velocities (px/s) into `out`, random direction, speed in [0.35, 1] * speed. */
export function burstVelocities(n: number, seed: number, speed: number, out: Float32Array): void {
  const rnd = mulberry32(seed)
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2
    const m = speed * (0.35 + 0.65 * rnd())
    out[i * 2] = Math.cos(a) * m
    out[i * 2 + 1] = Math.sin(a) * m
  }
}

/** Seeded static scatter (reduced motion): n interleaved positions uniformly inside w x h. */
export function scatterPositions(n: number, seed: number, w: number, h: number, out: Float32Array): void {
  const rnd = mulberry32(seed)
  for (let i = 0; i < n; i++) {
    out[i * 2] = rnd() * w
    out[i * 2 + 1] = rnd() * h
  }
}

/** Brush weight for a dot offset (dx, dy) from the brush centre: 1 at the centre, 0 at and beyond the radius. */
export function brushInfluence(dx: number, dy: number, radius: number): number {
  if (radius <= 0) return 0
  const q = 1 - (dx * dx + dy * dy) / (radius * radius)
  return q <= 0 ? 0 : q * q * (3 - 2 * q)
}

/** Frame-rate independent easing of `cur` toward `target` at `rate` (1/s) over dt seconds. Never overshoots. */
export function easeStep(cur: number, target: number, rate: number, dt: number): number {
  if (rate <= 0 || dt <= 0) return cur
  return cur + (target - cur) * (1 - Math.exp(-rate * dt))
}

/** Share of dots (0-100, rounded) within `eps` px of their targets. */
export function signalPercent(pos: ArrayLike<number>, targets: ArrayLike<number>, n: number, eps = HOME_EPS): number {
  if (n <= 0) return 0
  const e2 = eps * eps
  let home = 0
  for (let i = 0; i < n; i++) {
    const dx = pos[i * 2] - targets[i * 2]
    const dy = pos[i * 2 + 1] - targets[i * 2 + 1]
    if (dx * dx + dy * dy <= e2) home++
  }
  return Math.round((home / n) * 100)
}

/** Timestep for the elapsed game time: 1000 at the start, 0 at DURATION_MS and after. */
export function tAt(elapsedMs: number, durationMs = DURATION_MS): number {
  if (!(elapsedMs > 0)) return T_MAX
  if (elapsedMs >= durationMs) return 0
  return Math.max(0, Math.min(T_MAX, Math.round(T_MAX * (1 - elapsedMs / durationMs))))
}

/** Progress bar fill (0-1) for a timestep: 0 at t = 1000, 1 at t = 0. */
export function tProgress(t: number): number {
  return Math.max(0, Math.min(1, (T_MAX - t) / T_MAX))
}

/** The one-line verdict for a final signal score. */
export function resultLine(score: number): string {
  if (score >= 95) return 'clean sample.'
  if (score >= 85) return "you'd make a decent sampler."
  if (score >= 60) return 'still a bit noisy.'
  return 'pure noise. try again?'
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface BestStore {
  get(): number
  /** Records a score and returns the (possibly new) best. */
  record(score: number): { best: number; isNew: boolean }
}

function validScore(v: unknown): number {
  const n = typeof v === 'string' ? Number.parseInt(v, 10) : NaN
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0
}

/**
 * Best score in storage under BEST_KEY. Getting the storage or using it may throw (privacy
 * modes, sandboxed frames); then the best is kept in memory for the session.
 */
export function createBestStore(getStorage: () => StorageLike | null | undefined): BestStore {
  let memory = 0
  const read = (): number => {
    try {
      const s = getStorage()
      return s ? validScore(s.getItem(BEST_KEY)) : 0
    } catch {
      return 0
    }
  }
  return {
    get: () => Math.max(memory, read()),
    record(score) {
      const prev = Math.max(memory, read())
      const s = Math.max(0, Math.min(100, Math.round(score)))
      const best = Math.max(prev, s)
      memory = best
      try {
        getStorage()?.setItem(BEST_KEY, String(best))
      } catch {
        /* memory only */
      }
      return { best, isNew: s > prev }
    },
  }
}

/** Bottom-bar label at the end: "best 97% · clean sample." */
export function endLabel(best: number, score: number): string {
  return `best ${best}% · ${resultLine(score)}`
}
