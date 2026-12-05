// Timing of the noise -> image animation. Everything derives from one progress value p in
// [0, 1] (0 = noise, 1 = assembled), mapped to seconds on the mockup's timeline:
//   dot i flies from its delay d_i (0-0.9s) for 1.9s, then fades over 0.9s starting at d_i + 1.7s;
//   the crisp halftone fades in over the last 30% of p (2.45s to 3.5s), so it is fully in only
//   at p = 1; scrubbing back below about 0.95 fades it out again and the dots show through.
// The shader repeats dotFly/dotAlpha in GLSL; keep the two in sync.

export const TIMING = {
  fly: 1.9,
  maxDelay: 0.9,
  fadeAfter: 1.7,
  fade: 0.9,
  imgDelay: 2.45,
  imgFade: 1.05,
  /** Opacity of a dot while it flies (mockup: .35). */
  dotOpacity: 0.35,
  /** Scale of a dot at the start of its flight (mockup: .6). */
  startScale: 0.6,
  /** Hold on the noise for a beat when replaying. */
  replayHold: 0.25,
} as const

/** Seconds covered by p = 0..1: the last dot finishes fading. */
export const TOTAL = TIMING.maxDelay + TIMING.fadeAfter + TIMING.fade

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** Ease-out-expo, normalised so f(0) = 0 and f(1) = 1 (close to cubic-bezier(.16,1,.3,1)). */
export function easeOutExpo(t: number): number {
  const k = clamp01(t)
  return k >= 1 ? 1 : (1 - 2 ** (-10 * k)) / (1 - 2 ** -10)
}

export const progressToSeconds = (p: number) => clamp01(p) * TOTAL

/** Eased flight progress of a dot (0 = at its noise position, 1 = on the grid). */
export function dotFly(p: number, delay: number): number {
  return easeOutExpo((progressToSeconds(p) - delay) / TIMING.fly)
}

/** Opacity of a dot: dotOpacity while flying, then fades out once the crisp image takes over. */
export function dotAlpha(p: number, delay: number): number {
  const t = progressToSeconds(p) - delay - TIMING.fadeAfter
  return TIMING.dotOpacity * (1 - clamp01(t / TIMING.fade))
}

/** Opacity of the crisp halftone image: smoothstep from p = 0.7 to p = 1, continuous both ways. */
export function crispOpacity(p: number): number {
  const t = (progressToSeconds(p) - TIMING.imgDelay) / TIMING.imgFade
  const k = clamp01(t)
  return k * k * (3 - 2 * k)
}

export type Phase = 'noise' | 'assembling' | 'done'

/**
 * Noise -> assembling -> done, replayable. Time comes in from the caller (ms, e.g.
 * performance.now()) so it is testable. setProgress() takes over manually (scroll-driving).
 */
export class Timeline {
  progress = 0
  private playing = false
  private startMs = 0

  get phase(): Phase {
    if (this.progress >= 1) return 'done'
    return this.playing || this.progress > 0 ? 'assembling' : 'noise'
  }

  get isPlaying(): boolean {
    return this.playing
  }

  /** Start (or resume) playing from the current progress. */
  play(nowMs: number, holdS = 0): void {
    if (this.playing || this.progress >= 1) return
    this.startMs = nowMs + holdS * 1000 - this.progress * TOTAL * 1000
    this.playing = true
  }

  /** Back to noise, then play again after a short hold. */
  replay(nowMs: number): void {
    this.playing = false
    this.progress = 0
    this.play(nowMs, TIMING.replayHold)
  }

  /** Jump to p and stop autoplay. */
  set(p: number): void {
    this.playing = false
    this.progress = clamp01(p)
  }

  /** Advance to nowMs; returns true if progress changed. */
  tick(nowMs: number): boolean {
    if (!this.playing) return false
    const prev = this.progress
    this.progress = clamp01((nowMs - this.startMs) / (TOTAL * 1000))
    if (this.progress >= 1) this.playing = false
    return this.progress !== prev
  }
}

// ---- Assembly: how formed the portrait looks, 0 (noise) .. 1 (crisp) ----------------------
// The slider maps t linearly to this, not to raw progress. Raw progress is a poor visual scale:
// with ease-out-expo flights the dots' mean distance to target is already 95% gone at p = 0.4,
// yet the face only reads once dots sit within a fraction of the dot pitch, which happens late
// (p 0.49-0.74). So assembly blends the mean flight (coarse gathering) with the share of dots
// that have landed (residual <= landEps), then a short linear tail covers the crisp cross-fade.

export const ASSEMBLY = {
  /** A dot counts as landed once 1 - ease <= this (well under the dot pitch). */
  landEps: 0.002,
  /** Weight of the mean flight; the rest is the landed share. */
  flyWeight: 0.3,
  /** Assembly reached when the last dot lands; the remainder is the crisp cross-fade. */
  landedAt: 0.9,
  /** Delay samples for the mean (delays are uniform on [0, maxDelay]). */
  samples: 64,
} as const

/** Seconds of flight after which a dot is within landEps of its target. */
const LAND_S = (() => {
  // invert easeOutExpo(k) = 1 - landEps
  const target = (1 - ASSEMBLY.landEps) * (1 - 2 ** -10)
  return (-Math.log2(1 - target) / 10) * TIMING.fly
})()

/** Progress at which the last dot has landed. */
export const P_LANDED = (TIMING.maxDelay + LAND_S) / TOTAL

/** Mean flight progress over the delay spread: 1 - (mean distance left / start distance). */
export function meanFly(p: number): number {
  const n = ASSEMBLY.samples
  let sum = 0
  for (let i = 0; i < n; i++) sum += dotFly(p, ((i + 0.5) / n) * TIMING.maxDelay)
  return sum / n
}

/** Share of dots that have landed (residual <= landEps). */
export function landedShare(p: number): number {
  return clamp01((progressToSeconds(p) - LAND_S) / TIMING.maxDelay)
}

const FLY_AT_LANDED = meanFly(P_LANDED)

/** How formed the portrait looks: 0 = noise, ASSEMBLY.landedAt = all dots landed, 1 = crisp. */
export function assembly(p: number): number {
  const q = clamp01(p)
  const { flyWeight: w, landedAt } = ASSEMBLY
  if (q >= P_LANDED) return landedAt + (1 - landedAt) * ((q - P_LANDED) / (1 - P_LANDED))
  return landedAt * (w * (meanFly(q) / FLY_AT_LANDED) + (1 - w) * landedShare(q))
}

/** Inverse of assembly(): the progress that looks `a` formed. */
export function progressForAssembly(a: number): number {
  const target = clamp01(a)
  if (target <= 0) return 0
  if (target >= 1) return 1
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (assembly(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Diffusion timestep shown for a progress: t = 1000 (noise) .. 0 (signal), linear in assembly. */
export const progressToT = (p: number): number => Math.round((1 - assembly(p)) * 1000)

/** Caption: "2,904 dots · t = 500 · denoising". */
export function statusText(count: number | null, t: number): string {
  const state = t >= 1000 ? 'noise' : t <= 0 ? 'denoised' : 'denoising'
  const s = `t = ${t} · ${state}`
  return count == null ? s : `${count.toLocaleString('en-US')} dots · ${s}`
}
