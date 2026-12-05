import { clamp } from '../utils/math'
import { scrollToProgress } from './progress'

/** Document offset and height of a section, in px. */
export interface SectionBox {
  top: number
  height: number
}

export interface SectionLayout {
  hero: SectionBox
  transition: SectionBox
  explorer: SectionBox
  about: SectionBox
}

export type Range = [start: number, end: number]

/** Scroll ranges (px) for each scene, derived from the section boxes (PRD §3). */
export interface SceneRanges {
  /** A/B: #hero pinned (top at top -> bottom at bottom). */
  denoise: Range
  /** C: #transition from entering (top at bottom) to fully passed (bottom at bottom). */
  transition: Range
  /** D: #explorer from entering to its bottom reaching the viewport bottom. */
  explorer: Range
  /** E: #about entering until it reaches the top (or the end of the page). */
  about: Range
}

/** Share of the denoise range used for the morph; the rest holds the finished name. */
export const DENOISE_SHARE = 0.9
/** Scene 01 (pure noise) until this much denoise progress. t > 900 keeps the hint. */
export const NOISE_SCENE_END = 0.1

export function computeSceneRanges(
  layout: SectionLayout,
  viewportHeight: number,
  maxScroll: number,
): SceneRanges {
  const vh = viewportHeight
  const bottomAtBottom = (b: SectionBox) => b.top + b.height - vh
  const cap = (v: number) => Math.max(0, Math.min(v, maxScroll))

  const denoise: Range = [cap(layout.hero.top), cap(bottomAtBottom(layout.hero))]
  const transition: Range = [denoise[1], Math.max(denoise[1], cap(bottomAtBottom(layout.transition)))]
  const explorer: Range = [transition[1], Math.max(transition[1], cap(bottomAtBottom(layout.explorer)))]
  const about: Range = [explorer[1], Math.max(explorer[1], cap(layout.about.top))]
  return { denoise, transition, explorer, about }
}

export interface ScenePhase {
  /** Denoise (uProgress1) 0..1. */
  p1: number
  /** Name -> latent (uProgress2) 0..1. */
  p2: number
  /** Cloud settling behind the About section 0..1. */
  p3: number
  /** Scene index 1..5 for the HUD (01 noise, 02 denoise, 03 embed, 04 explorer, 05 about). */
  scene: number
  /** True while the explorer can take pointer input. */
  explorerActive: boolean
}

/**
 * Map a scroll offset to scene progress. With `reducedMotion`, progress snaps at the middle
 * of each range (the caller cross-fades), and the name is always fully formed.
 */
export function scenePhase(scroll: number, r: SceneRanges, reducedMotion = false): ScenePhase {
  const raw1 = clamp(scrollToProgress(scroll, r.denoise[0], r.denoise[1]) / DENOISE_SHARE)
  const raw2 = scrollToProgress(scroll, r.transition[0], r.transition[1])
  const raw3 = scrollToProgress(scroll, r.about[0], r.about[1])
  const snap = (v: number) => (v >= 0.5 ? 1 : 0)

  const p1 = reducedMotion ? 1 : raw1
  const p2 = reducedMotion ? snap(raw2) : raw2
  const p3 = reducedMotion ? snap(raw3) : raw3

  let scene: number
  if (scroll >= r.about[0] && r.about[1] > r.about[0]) scene = 5
  else if (scroll >= r.explorer[0] && r.explorer[1] > r.explorer[0]) scene = 4
  else if (scroll > r.transition[0]) scene = 3
  else if (raw1 >= NOISE_SCENE_END || reducedMotion) scene = 2
  else scene = 1

  return { p1, p2, p3, scene, explorerActive: scene === 4 }
}

export function formatSceneIndex(scene: number, total = 5): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(scene)} / ${pad(total)}`
}
