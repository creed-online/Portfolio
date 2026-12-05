import { clamp } from '../utils/math'

/** Map a scroll offset to 0..1 progress between `start` and `end` (clamped). */
export function scrollToProgress(scroll: number, start: number, end: number): number {
  if (end <= start) return scroll >= end ? 1 : 0
  return clamp((scroll - start) / (end - start))
}

/** HUD timestep: t = 1000 at progress 0, t = 0 at progress 1. */
export function progressToTimestep(progress: number, steps = 1000): number {
  return Math.round(steps * (1 - clamp(progress)))
}
