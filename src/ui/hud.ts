import { progressToTimestep } from '../scroll/progress'
import { formatSceneIndex } from '../scroll/scenes'

export interface HeroUiOptions {
  /** Called with the new seed when the visitor clicks "new seed". */
  onNewSeed: () => number
  /** Initial seed shown in the HUD. */
  seed: number
}

/** Format the HUD line, e.g. `t = 1000 · seed 42`. */
export function formatHud(progress: number, seed: number): string {
  return `t = ${progressToTimestep(progress)} · seed ${seed}`
}

/** Progress at which the subtitle shows (t <= 20). */
export const SUBTITLE_PROGRESS = 0.98
/** The scroll hint hides once t < 900 (design.md §4). */
export const HINT_PROGRESS = 0.1

/** `dims: 384 → 3 · method: UMAP` */
export function formatDims(dims: number, method: string): string {
  return `dims: ${dims} → 3 · method: ${method.toUpperCase()}`
}

/**
 * Binds the HUD and hero UI in index.html: t / seed readout, scene index, dims readout,
 * scroll hint, "new seed" button and subtitle. Only touches the DOM when something changes.
 */
export class HeroUi {
  private tEl: HTMLElement | null
  private seedEl: HTMLElement | null
  private sceneEl: HTMLElement | null
  private dimsEl: HTMLElement | null
  private hint: HTMLElement | null
  private subtitle: HTMLElement | null
  private button: HTMLButtonElement | null
  private seedBox: HTMLElement | null
  private seed: number
  private last = { t: -1, seed: -1, scene: -1, subtitle: false, hint: false, live: false }
  private onNewSeed: () => number

  constructor(options: HeroUiOptions) {
    this.seed = options.seed
    this.onNewSeed = options.onNewSeed
    this.tEl = document.querySelector('[data-hud-t]')
    this.seedEl = document.querySelector('[data-hud-seed]')
    this.sceneEl = document.querySelector('[data-hud-scene]')
    this.dimsEl = document.querySelector('[data-hud-dims]')
    this.hint = document.querySelector('[data-scroll-hint]')
    this.subtitle = document.querySelector('[data-hero-subtitle]')
    this.button = document.querySelector('[data-new-seed]')
    this.seedBox = document.querySelector('[data-hud-seedbox]')
    this.button?.addEventListener('click', this.handleNewSeed)
  }

  setDims(dims: number, method: string): void {
    if (this.dimsEl) this.dimsEl.textContent = formatDims(dims, method)
  }

  /** Update from the denoise progress (0 = noise, 1 = name) and the current scene (1..5). */
  update(progress: number, scene: number): void {
    const t = progressToTimestep(progress)
    if (t !== this.last.t && this.tEl) {
      this.tEl.textContent = String(t)
      this.last.t = t
    }
    const live = t > 0
    if (live !== this.last.live) {
      this.tEl?.classList.toggle('is-live', live)
      this.last.live = live
    }
    if (this.seed !== this.last.seed && this.seedEl) {
      this.seedEl.textContent = String(this.seed)
      this.last.seed = this.seed
    }
    if (scene !== this.last.scene) {
      if (this.sceneEl) this.sceneEl.textContent = formatSceneIndex(scene)
      this.dimsEl?.classList.toggle('is-visible', scene === 4)
      // The seed only matters while the noise is visible.
      this.seedBox?.classList.toggle('is-hidden', scene > 2)
      this.last.scene = scene
    }
    // The subtitle belongs to the formed name; it leaves when the name scatters (scene 03).
    const subtitle = progress >= SUBTITLE_PROGRESS && scene <= 2
    if (subtitle !== this.last.subtitle) {
      this.subtitle?.classList.toggle('is-visible', subtitle)
      this.last.subtitle = subtitle
    }
    const hideHint = progress > HINT_PROGRESS || scene > 2
    if (hideHint !== this.last.hint) {
      this.hint?.classList.toggle('is-hidden', hideHint)
      this.last.hint = hideHint
    }
  }

  dispose(): void {
    this.button?.removeEventListener('click', this.handleNewSeed)
  }

  private handleNewSeed = (): void => {
    this.seed = this.onNewSeed()
  }
}
