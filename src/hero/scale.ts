// Pure logic for the hero's "t = 1000 ···· [t = 640] —— t = 0" scrubber (src/hero/scrub.ts).
// The line reads left to right like the reverse diffusion: t = 1000 (noise) on the left,
// t = 0 (signal) on the right. The thumb's position along the line (0 = left, 1 = right) is
// 1 - t / 1000, and that is the portrait's *assembly* (how formed it looks, see
// portrait/timeline.ts), not its raw progress: raw progress would leave the face unreadable
// until about t = 450.

import { assembly, progressForAssembly, progressToT as portraitT } from '../portrait/timeline'

export const T_MAX = 1000
/** Arrow keys. */
export const STEP = 50
/** Shift + arrow, PageUp / PageDown. */
export const BIG_STEP = 200
/** Pointer positions snap to this, so the chip doesn't flicker through every integer. */
export const POINTER_SNAP = 10

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

export const clampT = (t: number): number => clamp(Math.round(t), 0, T_MAX)

/** Thumb position along the line: 0 = left (t = 1000), 1 = right (t = 0). */
export const tToPos = (t: number): number => 1 - clamp(t, 0, T_MAX) / T_MAX

/** Portrait progress for a timestep. */
export const tToProgress = (t: number): number => progressForAssembly(tToPos(t))

/** Timestep for a portrait progress (inverse of tToProgress, rounded). */
export const progressToT = portraitT

/** Thumb position for a portrait progress (unrounded, for smooth autoplay). */
export const progressToPos = (p: number): number => assembly(p)

/**
 * Pointer x -> t. The thumb's centre travels from thumbW / 2 to width - thumbW / 2, so the
 * chip never leaves the line. grabOffset is where the pointer caught the thumb, relative to its
 * centre, so grabbing it off-centre doesn't make it jump.
 */
export function pointerToT(
  clientX: number,
  track: { left: number; width: number },
  thumbW: number,
  grabOffset = 0,
  snap = POINTER_SNAP,
): number {
  const travel = track.width - thumbW
  if (!(travel > 0)) return T_MAX / 2
  const pos = clamp((clientX - grabOffset - track.left - thumbW / 2) / travel, 0, 1)
  const t = (1 - pos) * T_MAX
  return clampT(snap > 0 ? Math.round(t / snap) * snap : t)
}

/**
 * Keyboard -> new t, or null if the key isn't ours. Left / right follow the line (left = more
 * noise = larger t). Up / PageUp raise the value, as for any ARIA slider. Home / End jump to
 * the start (t = 1000, noise) and end (t = 0, signal) of the line.
 */
export function keyStep(key: string, shift: boolean, t: number): number | null {
  const step = shift ? BIG_STEP : STEP
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowUp':
      return clampT(t + step)
    case 'ArrowRight':
    case 'ArrowDown':
      return clampT(t - step)
    case 'PageUp':
      return clampT(t + BIG_STEP)
    case 'PageDown':
      return clampT(t - BIG_STEP)
    case 'Home':
      return T_MAX
    case 'End':
      return 0
    default:
      return null
  }
}

/** aria-valuetext, e.g. "t = 640, noise". */
export function valueText(t: number): string {
  const v = clampT(t)
  return `t = ${v}, ${v >= T_MAX / 2 ? 'noise' : 'signal'}`
}

/** Text on the chip: the timestep, or the original "noise → signal" tag at either end. */
export function thumbText(t: number): string {
  const v = clampT(t)
  return v === 0 || v === T_MAX ? 'noise → signal' : `t = ${v}`
}
