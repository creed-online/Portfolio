/**
 * Scroll reveals: sections below the hero come into focus as they scroll into view, the way the
 * hero's name comes out of the noise (a short blur-to-sharp, fade and rise; CSS in style.css).
 *
 * Nothing is hidden unless this runs: the page only gets `.has-reveal` when motion is allowed
 * and IntersectionObserver exists, so no-JS visitors and reduced-motion users see everything at once.
 */

/** What reveals. The hero is left alone: it has its own denoise. */
export const REVEAL_SELECTORS: readonly string[] = [
  '.latent .section-head',
  '.latent__figure',
  '.work__list',
  '.contrib',
  '.about',
  '.infotree__head',
  '.infotree__tree',
  '.reviews__body',
  '.contact__title',
  '.contact__links',
]

/** Whether to animate at all. */
export function revealEnabled(reducedMotion: boolean, hasObserver: boolean): boolean {
  return !reducedMotion && hasObserver
}

export function mountReveal(doc: Document = document): void {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!revealEnabled(reduced, typeof IntersectionObserver !== 'undefined')) return
  const targets = REVEAL_SELECTORS.flatMap((s) => Array.from(doc.querySelectorAll<HTMLElement>(s)))
  // Anything already on screen (a reload halfway down the page) shows at once, without a flash.
  const vh = window.innerHeight
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('is-revealed')
        io.unobserve(e.target)
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  )
  for (const el of targets) {
    const r = el.getBoundingClientRect()
    if (r.top < vh && r.bottom > 0) continue
    el.classList.add('reveal')
    io.observe(el)
  }
  doc.documentElement.classList.add('has-reveal')
}
