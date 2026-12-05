import { progressToTimestep } from '../scroll/progress'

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

/**
 * Binds the static hero UI in index.html: HUD readout, scroll hint, "new seed" button
 * and subtitle. Only touches the DOM when something changes.
 */
export class HeroUi {
  private hudText: HTMLElement | null
  private hint: HTMLElement | null
  private subtitle: HTMLElement | null
  private button: HTMLButtonElement | null
  private seed: number
  private lastHud = ''
  private lastSubtitle: boolean | null = null
  private hintHidden = false
  private onNewSeed: () => number

  constructor(options: HeroUiOptions) {
    this.seed = options.seed
    this.onNewSeed = options.onNewSeed
    this.hudText = document.querySelector('[data-hud-text]')
    this.hint = document.querySelector('[data-scroll-hint]')
    this.subtitle = document.querySelector('[data-hero-subtitle]')
    this.button = document.querySelector('[data-new-seed]')
    this.button?.addEventListener('click', this.handleNewSeed)
  }

  /** Update from the current denoise progress (0 = noise, 1 = name). */
  update(progress: number): void {
    const text = formatHud(progress, this.seed)
    if (text !== this.lastHud && this.hudText) {
      this.hudText.textContent = text
      this.lastHud = text
    }
    const show = progress >= SUBTITLE_PROGRESS
    if (show !== this.lastSubtitle && this.subtitle) {
      this.subtitle.classList.toggle('is-visible', show)
      this.lastSubtitle = show
    }
  }

  /** Hide the hint once the visitor starts scrolling; show it again back at the top. */
  setScroll(scroll: number): void {
    const hide = scroll > 8
    if (hide !== this.hintHidden && this.hint) {
      this.hint.classList.toggle('is-hidden', hide)
      this.hintHidden = hide
    }
  }

  dispose(): void {
    this.button?.removeEventListener('click', this.handleNewSeed)
  }

  private handleNewSeed = (): void => {
    this.seed = this.onNewSeed()
    this.lastHud = ''
  }
}
