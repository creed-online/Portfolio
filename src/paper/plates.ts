import { easeTo, plateTokens, lightDirection, plateOffset, plateTarget, scrollVelocity, springAtRest, stepSpring, type Spring } from './math'

/** The big serif headings that print as two plates. The hero name is deliberately not here. */
export const PLATE_SELECTOR = '.display-2, .contact__title'

/** Headings that are currently on screen (an IntersectionObserver keeps the set; no API: everything counts). */
function trackVisible(
  heads: HTMLElement[],
  onShow: (h: HTMLElement) => void,
): { visible: Set<HTMLElement>; disconnect: () => void } {
  const visible = new Set<HTMLElement>()
  if (typeof IntersectionObserver === 'undefined') {
    for (const h of heads) visible.add(h)
    return { visible, disconnect: () => {} }
  }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const h = e.target as HTMLElement
      if (e.isIntersecting) {
        visible.add(h)
        onShow(h)
      } else visible.delete(h)
    }
  })
  for (const h of heads) io.observe(h)
  return { visible, disconnect: () => io.disconnect() }
}

/** Wraps every word of the heading's text in a span carrying `data-plate`; CSS draws the plate from it. */
function splitIntoPlateWords(node: Node, doc: Document): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const frag = doc.createDocumentFragment()
      const text = child.textContent ?? ''
      const lead = /^\s+/.exec(text)?.[0]
      if (lead) frag.append(lead)
      for (const { word, space } of plateTokens(text)) {
        const w = doc.createElement('span')
        w.className = 'plate-word'
        w.dataset.plate = word
        w.textContent = word
        frag.append(w)
        if (space) frag.append(space)
      }
      child.replaceWith(frag)
    } else if (child.nodeType === Node.ELEMENT_NODE && !(child as Element).classList.contains('plate-word')) {
      splitIntoPlateWords(child, doc)
    }
  }
}

/**
 * Adds an infrared plate behind each heading's words. The plate is a ::before on a per-word span,
 * drawn from its data-plate attribute, so the page text exists once (Ctrl+F finds each word once and
 * screen readers read it once) and the italic <i> look carries over. The plates drift out of register
 * with scroll speed and spring back when scrolling stops. Only CSS variables on on-screen headings change.
 * Headings that already have a plate, or that the letterpress footer took over, are skipped.
 */
export function mountPlates(gain: number, doc: Document = document): () => void {
  const heads = Array.from(doc.querySelectorAll<HTMLElement>(PLATE_SELECTOR)).filter(
    (h) => !h.classList.contains('has-plate') && !h.hasAttribute('data-letterpress'),
  )
  for (const h of heads) {
    splitIntoPlateWords(h, doc)
    h.classList.add('has-plate')
  }
  let px = '0px'
  let py = '0px'
  const write = (h: HTMLElement): void => {
    h.style.setProperty('--plate-x', px)
    h.style.setProperty('--plate-y', py)
  }
  const { visible, disconnect: stopWatching } = trackVisible(heads, write)
  let spring: Spring = { pos: 0, vel: 0 }
  let lastY = window.scrollY
  let lastT = performance.now()
  let vel = 0
  let raf = 0
  let lastFrame = 0

  const apply = (pos: number): void => {
    const o = plateOffset(pos)
    px = o.x.toFixed(2) + 'px'
    py = o.y.toFixed(2) + 'px'
    for (const h of visible) write(h)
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
    stopWatching()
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
  let mx = 0
  let my = 0
  let lx = '-0.60'
  let ly = '-0.80'
  const write = (h: HTMLElement): void => {
    h.style.setProperty('--lx', lx)
    h.style.setProperty('--ly', ly)
  }
  const { visible, disconnect: stopWatching } = trackVisible(heads, write)
  const flush = (): void => {
    raf = 0
    const d = lightDirection(mx, my, window.innerWidth, window.innerHeight)
    lx = d.x.toFixed(2)
    ly = d.y.toFixed(2)
    for (const h of visible) write(h)
  }
  const onMove = (e: PointerEvent): void => {
    mx = e.clientX
    my = e.clientY
    if (!raf) raf = requestAnimationFrame(flush)
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  return () => {
    stopWatching()
    window.removeEventListener('pointermove', onMove)
    if (raf) cancelAnimationFrame(raf)
  }
}
