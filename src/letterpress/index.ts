import { STEP, blockVisibility, claimMount, createSort, resize, isSettled, nudge, step, type Sort } from './physics'
import { STAMP_MS, stampText } from './stamp'

/**
 * Footer headline as lead type. Each letter becomes a block the pointer can knock about (physics.ts);
 * the springs bring it home. The real heading text stays in a visually hidden span so assistive
 * tech reads it once, and the letter blocks are aria-hidden. rAF runs only while something moves.
 */

interface Piece {
  el: HTMLElement
  sort: Sort
  /** Home centre in viewport px (measured lazily). */
  cx: number
  cy: number
}

const RADIUS = 70
const MAX_FRAME = 1 / 20

/** Turns the title's text and <i> nodes into letter blocks. Returns the blocks and the plain text. */
function buildBlocks(root: HTMLElement): { frag: DocumentFragment; letters: HTMLElement[]; text: string } {
  const frag = document.createDocumentFragment()
  const letters: HTMLElement[] = []
  let text = ''
  const walk = (node: Node, into: DocumentFragment | HTMLElement): void => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = (child.textContent ?? '').split(/(\s+)/)
        for (const part of parts) {
          if (!part) continue
          text += part
          if (/^\s+$/.test(part)) {
            into.append(' ')
            continue
          }
          const word = document.createElement('span')
          word.className = 'lp__word'
          for (const ch of part) {
            const l = document.createElement('span')
            l.className = 'lp__sort'
            l.textContent = ch
            word.append(l)
            letters.push(l)
          }
          into.append(word)
        }
      } else if (child instanceof HTMLBRElement) {
        text += ' '
        into.append(document.createElement('br'))
      } else if (child instanceof HTMLElement) {
        const copy = document.createElement(child.tagName.toLowerCase())
        into.append(copy)
        walk(child, copy)
      }
    })
  }
  walk(root, frag)
  return { frag, letters, text: text.replace(/\s+/g, ' ').trim() }
}

export function mountLetterpress(title: HTMLElement): void {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) return // static type: leave the heading as written
  if (!claimMount(title.dataset)) return

  const { frag, letters, text } = buildBlocks(title)
  const sr = document.createElement('span')
  sr.className = 'visually-hidden'
  sr.textContent = text
  const visual = document.createElement('span')
  visual.className = 'lp'
  visual.setAttribute('aria-hidden', 'true')
  visual.append(frag)
  title.replaceChildren(sr, visual)
  title.classList.add('is-letterpress')

  const pieces: Piece[] = letters.map((el) => {
    const r = el.getBoundingClientRect()
    return { el, sort: createSort(r.width, r.height), cx: 0, cy: 0 }
  })

  let dirty = true
  const measure = (): void => {
    for (const p of pieces) {
      const r = p.el.getBoundingClientRect()
      // The bounding box of a tilted block is centred on the block, so subtract the offset.
      p.cx = r.left + r.width / 2 - p.sort.x
      p.cy = r.top + r.height / 2 - p.sort.y
      if (p.sort.w !== p.el.offsetWidth || p.sort.h !== p.el.offsetHeight) resize(p.sort, p.el.offsetWidth, p.el.offsetHeight)
    }
    dirty = false
  }
  window.addEventListener('scroll', () => (dirty = true), { passive: true })
  window.addEventListener('resize', () => (dirty = true), { passive: true })
  // A web font swapping in changes the block sizes.
  void document.fonts?.ready.then(() => (dirty = true))
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (dirty = true)).observe(title)

  let raf = 0
  let last = 0
  let acc = 0
  const tick = (now: number): void => {
    const dt = Math.min(MAX_FRAME, (now - last) / 1000)
    last = now
    acc += dt
    while (acc >= STEP) {
      acc -= STEP
      for (const p of pieces) step(p.sort)
    }
    for (const p of pieces) {
      const s = p.sort
      p.el.classList.toggle('is-moving', !isSettled(s))
      if (isSettled(s)) p.el.style.removeProperty('--lp')
      else p.el.style.setProperty('--lp', blockVisibility(s).toFixed(3))
      p.el.style.transform = isSettled(s) ? '' : `translate(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px) rotate(${s.a.toFixed(4)}rad)`
    }
    raf = pieces.some((p) => !isSettled(p.sort)) ? requestAnimationFrame(tick) : 0
  }
  const wake = (): void => {
    if (raf) return
    last = performance.now()
    acc = 0
    raf = requestAnimationFrame(tick)
  }

  let px = 0
  let py = 0
  let pt = 0
  const knock = (x: number, y: number, vx: number, vy: number): void => {
    if (dirty) measure()
    let hit = false
    for (const p of pieces) if (nudge(p.sort, p.cx, p.cy, x, y, vx, vy, RADIUS)) hit = true
    if (hit) wake()
  }
  title.addEventListener(
    'pointermove',
    (e) => {
      const now = e.timeStamp
      const dt = (now - pt) / 1000
      if (pt && dt > 0 && dt < 0.2) knock(e.clientX, e.clientY, (e.clientX - px) / dt, (e.clientY - py) / dt)
      px = e.clientX
      py = e.clientY
      pt = now
    },
    { passive: true },
  )
  title.addEventListener('pointerleave', () => (pt = 0), { passive: true })
  // A tap pokes the letters under the finger; the title allows vertical panning, so scrolling is never blocked.
  title.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse') knock(e.clientX, e.clientY, 0, -500)
      else knock(e.clientX, e.clientY, (Math.random() - 0.5) * 300, -500)
      px = e.clientX
      py = e.clientY
      pt = e.timeStamp
    },
    { passive: true },
  )
}

/** Stamps a short debossed line beside `anchor`; it fades out and removes itself. */
export function showStamp(anchor: HTMLElement, ok: boolean): void {
  const host = anchor.parentElement
  if (!host) return
  host.querySelectorAll('.stamp').forEach((n) => n.remove())
  const el = document.createElement('span')
  el.className = 'stamp'
  el.setAttribute('aria-hidden', 'true') // the toast already announces it
  el.textContent = stampText(ok)
  host.append(el)
  setTimeout(() => el.remove(), STAMP_MS)
}
