import gsap from 'gsap'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

export interface ScrollOptions {
  /** Smooth scrolling with Lenis. Off for reduced motion (native scroll). */
  smooth: boolean
}

export type ScrollListener = (scroll: number) => void

/**
 * Lenis smooth scroll driven by the GSAP ticker (native scroll with reduced motion).
 * Scene progress is computed from section boxes in src/scroll/scenes.ts.
 */
export class ScrollController {
  readonly lenis: Lenis | null
  private listeners = new Set<ScrollListener>()
  private tick = (time: number): void => {
    this.lenis?.raf(time * 1000)
  }
  private handleNativeScroll = (): void => this.emit(window.scrollY)

  constructor(options: ScrollOptions) {
    if (options.smooth) {
      this.lenis = new Lenis({ autoRaf: false })
      this.lenis.on('scroll', (l: Lenis) => this.emit(l.scroll))
      gsap.ticker.add(this.tick)
      gsap.ticker.lagSmoothing(0)
    } else {
      this.lenis = null
      window.addEventListener('scroll', this.handleNativeScroll, { passive: true })
    }
  }

  /** Current scroll offset in px. */
  get scroll(): number {
    return this.lenis ? this.lenis.scroll : window.scrollY
  }

  /** Called on every scroll update with the scroll offset. Returns an unsubscribe fn. */
  onScroll(cb: ScrollListener): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  dispose(): void {
    this.listeners.clear()
    if (this.lenis) {
      gsap.ticker.remove(this.tick)
      this.lenis.destroy()
    } else {
      window.removeEventListener('scroll', this.handleNativeScroll)
    }
  }

  private emit(scroll: number): void {
    for (const cb of this.listeners) cb(scroll)
  }
}
