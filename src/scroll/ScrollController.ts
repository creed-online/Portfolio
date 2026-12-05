import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

gsap.registerPlugin(ScrollTrigger)

export interface ScrollOptions {
  /** Smooth scrolling with Lenis. Off for reduced motion (native scroll). */
  smooth: boolean
}

export type ScrollListener = (scroll: number) => void

/**
 * Lenis smooth scroll synced with GSAP ScrollTrigger. Later tasks register more
 * triggers / timelines through addTrigger() and addTimeline(); dispose() kills them all.
 */
export class ScrollController {
  readonly lenis: Lenis | null
  private triggers: ScrollTrigger[] = []
  private timelines: gsap.core.Timeline[] = []
  private listeners = new Set<ScrollListener>()
  private tick = (time: number): void => {
    this.lenis?.raf(time * 1000)
  }
  private handleNativeScroll = (): void => this.emit(window.scrollY)

  constructor(options: ScrollOptions) {
    if (options.smooth) {
      this.lenis = new Lenis({ autoRaf: false })
      this.lenis.on('scroll', ScrollTrigger.update)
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

  /** Create a ScrollTrigger that is cleaned up with this controller. */
  addTrigger(vars: ScrollTrigger.StaticVars): ScrollTrigger {
    const trigger = ScrollTrigger.create(vars)
    this.triggers.push(trigger)
    return trigger
  }

  /** Create a scroll-scrubbed timeline that is cleaned up with this controller. */
  addTimeline(scrollTrigger: ScrollTrigger.Vars, vars: gsap.TimelineVars = {}): gsap.core.Timeline {
    const tl = gsap.timeline({ ...vars, scrollTrigger })
    this.timelines.push(tl)
    return tl
  }

  refresh(): void {
    ScrollTrigger.refresh()
  }

  dispose(): void {
    for (const tl of this.timelines) {
      tl.scrollTrigger?.kill()
      tl.kill()
    }
    for (const t of this.triggers) t.kill()
    this.timelines = []
    this.triggers = []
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
