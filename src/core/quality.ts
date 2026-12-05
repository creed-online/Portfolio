/**
 * Adaptive quality (design.md §6). Feed it frame deltas; when frames stay slower than
 * `slowFrameMs` for `sustainSeconds`, it steps the level up by one:
 *   0 full · 1 no bloom · 2 pixel ratio 1 · 3 half the particles.
 */
export const MAX_QUALITY_LEVEL = 3

export interface QualityOptions {
  slowFrameMs: number
  sustainSeconds: number
  /** Ignore this many seconds after start (shader compile, data load). */
  warmupSeconds: number
}

export class QualityGovernor {
  level = 0
  private elapsed = 0
  private slowFor = 0
  private ema = 0
  private readonly options: QualityOptions

  constructor(options: QualityOptions) {
    this.options = options
  }

  /** Smoothed frame time in ms. */
  get frameMs(): number {
    return this.ema
  }

  /** Returns the new level if it changed this frame, otherwise null. */
  sample(deltaSeconds: number): number | null {
    if (!(deltaSeconds > 0)) return null
    this.elapsed += deltaSeconds
    const ms = deltaSeconds * 1000
    this.ema = this.ema === 0 ? ms : this.ema + (ms - this.ema) * 0.1
    if (this.elapsed < this.options.warmupSeconds || this.level >= MAX_QUALITY_LEVEL) return null

    if (this.ema > this.options.slowFrameMs) this.slowFor += deltaSeconds
    else this.slowFor = 0

    if (this.slowFor >= this.options.sustainSeconds) {
      this.slowFor = 0
      this.ema = 0
      this.level++
      return this.level
    }
    return null
  }
}
