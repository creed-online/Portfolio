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

export function statusText(count: number | null, phase: Phase): string {
  const state = phase === 'done' ? 't = 0 · denoised' : 't = 1000 · noise'
  return count == null ? state : `${count.toLocaleString('en-US')} dots · ${state}`
}
