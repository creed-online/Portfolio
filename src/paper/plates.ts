import { easeTo, lightDirection, plateOffset, plateTarget, scrollVelocity, springAtRest, stepSpring, type Spring } from './math'

/** The big serif headings that print as two plates. The hero name is deliberately not here. */
export const PLATE_SELECTOR = '.display-2, .contact__title'

/**
 * Adds an infrared plate behind each heading: an aria-hidden clone, multiplied over the paper, that
 * drifts out of register with scroll speed and springs back when scrolling stops. The heading's own
 * text stays the one real, selectable copy. Only CSS variables on the headings change per frame.
 */
export function mountPlates(gain: number, doc: Document = document): () => void {
  const heads = Array.from(doc.querySelectorAll<HTMLElement>(PLATE_SELECTOR))
  for (const h of heads) {
    const plate = doc.createElement('span')
    plate.className = 'plate'
    plate.setAttribute('aria-hidden', 'true')
    plate.innerHTML = h.innerHTML
    h.classList.add('has-plate')
    h.prepend(plate)
  }
  let spring: Spring = { pos: 0, vel: 0 }
  let lastY = window.scrollY
  let lastT = performance.now()
  let vel = 0
  let raf = 0
  let lastFrame = 0

  const apply = (pos: number): void => {
    const o = plateOffset(pos)
    const x = o.x.toFixed(2)
    const y = o.y.toFixed(2)
    for (const h of heads) {
      h.style.setProperty('--plate-x', x + 'px')
      h.style.setProperty('--plate-y', y + 'px')
    }
  }

  const frame = (t: number): void => {
    raf = 0
    const dt = (t - lastFrame) / 1000
    lastFrame = t
    // Scroll speed fades if no scroll event arrives (events stop when the page stops).
    if (t - lastT > 90) vel = 0
    const target = plateTarget(vel, gain)
    spring = stepSpring(spring, target, dt)
    if (springAtRest(spring, target) && target === 0) {
      spring = { pos: 0, vel: 0 }
      apply(0)
      return
    }
    apply(spring.pos)
    raf = requestAnimationFrame(frame)
  }

  const onScroll = (): void => {
    const now = performance.now()
    const y = window.scrollY
    const v = scrollVelocity(y - lastY, now - lastT)
    // Smooth the instantaneous speed a little so single big events do not jerk the plate.
    vel = easeTo(vel, v, 50, 30)
    lastY = y
    lastT = now
    if (!raf) {
      lastFrame = now
      raf = requestAnimationFrame(frame)
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    window.removeEventListener('scroll', onScroll)
    if (raf) cancelAnimationFrame(raf)
  }
}

/**
 * Debossed headings: the light direction (from the pointer, throttled to one write per frame) goes
 * into --lx / --ly on the headings only, so no page-wide style recalculation.
 */
export function mountHeadingLight(doc: Document = document): () => void {
  const heads = Array.from(doc.querySelectorAll<HTMLElement>('.display-2'))
  let raf = 0
  let px = 0
  let py = 0
  const flush = (): void => {
    raf = 0
    const d = lightDirection(px, py, window.innerWidth, window.innerHeight)
    const x = d.x.toFixed(2)
    const y = d.y.toFixed(2)
    for (const h of heads) {
      h.style.setProperty('--lx', x)
      h.style.setProperty('--ly', y)
    }
  }
  const onMove = (e: PointerEvent): void => {
    px = e.clientX
    py = e.clientY
    if (!raf) raf = requestAnimationFrame(flush)
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  return () => {
    window.removeEventListener('pointermove', onMove)
    if (raf) cancelAnimationFrame(raf)
  }
}
