import type { ScrollController } from './ScrollController'

export interface ProgressTarget {
  value: number
}

/**
 * Scrub `target.value` from 0 to 1 while #hero scrolls past (top hits top -> bottom hits bottom).
 * Scrolling back up runs it in reverse, which re-noises the particles.
 */
export function registerHeroScroll(
  scroll: ScrollController,
  target: ProgressTarget,
  trigger: string | Element = '#hero',
): gsap.core.Timeline {
  const tl = scroll.addTimeline({
    trigger,
    start: 'top top',
    end: 'bottom bottom',
    scrub: true,
  })
  tl.fromTo(target, { value: 0 }, { value: 1, ease: 'none' })
  return tl
}
