/**
 * Contribution skyline: the pure geometry behind the 3D view (no three.js, no DOM), so it can be
 * unit-tested in Node. src/contrib/skyline3d.ts turns these numbers into a WebGL scene.
 *
 * Units: one calendar cell (a day's slot in the grid) is 1 x 1; bars are slightly narrower so
 * a thin gap separates them. The grid is centred on the origin: x runs along the weeks
 * (oldest to the left), z along the weekdays (Sunday at the back, Saturday at the front), y is up.
 */
import { layoutWeeks, monthLabels, type ContribData, type ContribDay } from './data'

export const BAR = 0.84
/** Height of the tallest bar, in cells. */
export const MAX_HEIGHT = 7
/** Smallest bar for a day with any contributions, so a single commit still reads as a bar. */
export const MIN_STUB = 0.22
/** Days with no contributions are flat tiles this thick. */
export const FLAT = 0.05

export const PAPER = 0xefece6
export const INK = 0x121212
export const INFRARED = 0xff2e4d
export const ROW_HOVER = 0xe6e2da

/** Same ramp as the 2D squares (.contrib__cell.l1..l3 in style.css); level 4 is solid. */
export const LEVEL_OPACITY: readonly number[] = [0, 0.3, 0.55, 0.8, 1]

/** Mixes 0xRRGGBB colours: `t` of `b` over `a`. */
export function mixHex(a: number, b: number, t: number): number {
  const ch = (shift: number) => {
    const x = (a >> shift) & 255
    const y = (b >> shift) & 255
    return Math.round(x + (y - x) * t) & 255
  }
  return (ch(16) << 16) | (ch(8) << 8) | ch(0)
}

/**
 * The solid colour a 2D square of this level shows: infrared at the level's opacity over paper
 * (level 0 is the grey tile). Solid colours keep the 3D bars opaque, so nothing sorts wrongly.
 */
export function levelColor(level: number): number {
  const l = Math.max(0, Math.min(4, Math.round(level)))
  return l === 0 ? ROW_HOVER : mixHex(PAPER, INFRARED, LEVEL_OPACITY[l])
}

/** Bar height in cells: sqrt scale so a few busy days don't flatten the rest; 0 -> a flat tile. */
export function barHeight(count: number, max: number): number {
  if (!(count > 0) || !(max > 0)) return FLAT
  const t = Math.sqrt(Math.min(count, max) / max)
  return MIN_STUB + t * (MAX_HEIGHT - MIN_STUB)
}

export interface Bar {
  day: ContribDay
  col: number
  row: number
  /** Centre of the bar's footprint. */
  x: number
  z: number
  height: number
  color: number
}

/** Position of a grid slot, with the grid centred on the origin. */
export function gridPosition(col: number, row: number, cols: number): { x: number; z: number } {
  return { x: col - (cols - 1) / 2, z: row - 3 }
}

/** One bar for each day that exists (gaps in the data stay empty, as in 2D). */
export function skylineBars(data: ContribData): { bars: Bar[]; cols: number } {
  const weeks = layoutWeeks(data.days)
  const cols = weeks.length
  const max = data.days.reduce((m, d) => Math.max(m, d.count), 0)
  const bars: Bar[] = []
  weeks.forEach((week, col) =>
    week.forEach((day, row) => {
      if (!day) return
      bars.push({ day, col, row, ...gridPosition(col, row, cols), height: barHeight(day.count, max), color: levelColor(day.level) })
    }),
  )
  return { bars, cols }
}

/** Month labels along the front edge: x of the first column of each month. */
export function skylineMonths(data: ContribData): { x: number; label: string }[] {
  const weeks = layoutWeeks(data.days)
  return monthLabels(weeks).map(({ col, label }) => ({ x: gridPosition(col, 0, weeks.length).x, label }))
}

export interface Orbit {
  yaw: number
  pitch: number
}
/** The resting view: turned slightly, looking down about 40 degrees. */
export const HOME: Orbit = { yaw: 0.16, pitch: 0.72 }
export const YAW_RANGE: readonly [number, number] = [-0.45, 0.7]
export const PITCH_RANGE: readonly [number, number] = [0.35, 1.05]

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v))

/** Keeps a view inside the allowed range (the user can only rotate a little). */
export function clampOrbit(o: Orbit): Orbit {
  return { yaw: clamp(o.yaw, YAW_RANGE), pitch: clamp(o.pitch, PITCH_RANGE) }
}

/** Slow idle sway around the resting view; `t` in seconds. Stays well inside the ranges. */
export function swayOffset(t: number): number {
  return Math.sin(t * 0.35) * 0.07
}

/** Camera distance that fits a box of half-width `halfW` and half-height `halfH` (cells) in view. */
export function fitDistance(halfW: number, halfH: number, fovDeg: number, aspect: number): number {
  const tan = Math.tan((fovDeg * Math.PI) / 360)
  return Math.max(halfW / (tan * aspect), halfH / tan)
}

/** Canvas width/height: wide on desktop; taller on phones so the bars aren't slivers. */
export function canvasAspect(width: number): number {
  return width < 560 ? 2.0 : 2.7
}

export function skylineSummary(data: ContribData): string {
  return `3D skyline of ${data.total} contributions on GitHub in the last year: one bar per day, taller means more. Drag to rotate.`
}

export const MODE_KEY = 'contrib-view'
export type Mode = '2d' | '3d'
export interface PrefStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** The saved choice; anything unreadable (or private mode throwing) means the 2D default. */
export function readMode(storage: PrefStorage | null | undefined): Mode {
  try {
    return storage?.getItem(MODE_KEY) === '3d' ? '3d' : '2d'
  } catch {
    return '2d'
  }
}

export function writeMode(storage: PrefStorage | null | undefined, mode: Mode): void {
  try {
    storage?.setItem(MODE_KEY, mode)
  } catch {
    // storage unavailable: the choice just won't persist
  }
}
