import {
  arcPath, clampToEdge, describeRelated, formatScore, rowEnd, scoreStyle, startPoint,
  type AttentionData, type AttentionPhrase, type Box, type Pt,
} from './math'

export { validateAttention } from './math'

const NS = 'http://www.w3.org/2000/svg'

export interface AttentionDeps {
  /** Item id -> display title. */
  titles: ReadonlyMap<string, string>
  /** Viewport position of an item's dot in Fig. 1 (null when the figure is not mounted or the dot is unknown). */
  dot: (id: string) => Pt | null
}

interface Thread {
  id: string
  score: number
  row: HTMLElement | null
  path: SVGPathElement
  arrow: SVGPolygonElement
  label: SVGTextElement
  ring: SVGCircleElement
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, cls: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag)
  el.setAttribute('class', cls)
  return el
}

/**
 * Attention threads: hovering (or focusing, or tapping) a marked phrase in the About copy draws thin
 * infrared arcs to the items it is most similar to (scores precomputed by scripts/attention.py), ending
 * on the work-index rows and Fig. 1's dots. One fixed SVG overlay, no pointer events, no layout shift.
 */
export function mountAttention(data: AttentionData, deps: AttentionDeps, doc: Document = document): () => void {
  const byId = new Map<string, AttentionPhrase>(data.phrases.map((p) => [p.id, p]))
  const phrases = Array.from(doc.querySelectorAll<HTMLElement>('[data-attn]')).filter((el) => byId.has(el.dataset.attn ?? ''))
  if (phrases.length === 0) return () => {}
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  const root = document.createElementNS(NS, 'svg')
  root.setAttribute('class', 'attn-layer')
  root.setAttribute('aria-hidden', 'true')
  doc.body.append(root)

  let active: HTMLElement | null = null
  let threads: Thread[] = []
  let raf = 0
  let touchTap = false

  const nameOf = (id: string) => deps.titles.get(id) ?? id

  for (const el of phrases) {
    const p = byId.get(el.dataset.attn!)!
    el.classList.add('attn')
    el.tabIndex = 0
    el.setAttribute('aria-description', describeRelated(p.top.map((t) => nameOf(t.id))))
  }

  const layout = (): void => {
    raf = 0
    if (!active) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const lines: Box[] = Array.from(active.getClientRects())
    for (const [i, t] of threads.entries()) {
      // Prefer the row when it is on screen, then a visible dot, then whichever exists off screen.
      let end: Pt | null = null
      let kind: 'row' | 'dot' = 'row'
      const r = t.row?.getBoundingClientRect()
      const rowPt = r ? rowEnd(r) : null
      const rowVisible = !!r && r.bottom > 0 && r.top < vh
      const dotPt = deps.dot(t.id)
      const dotVisible = !!dotPt && dotPt.x >= 0 && dotPt.x <= vw && dotPt.y >= 0 && dotPt.y <= vh
      if (rowPt && rowVisible) end = rowPt
      else if (dotPt && dotVisible) (end = dotPt), (kind = 'dot')
      else if (rowPt) end = { x: rowPt.x + 80 + i * 170, y: rowPt.y } // off screen: spread the arrows along the edge
      else if (dotPt) (end = dotPt), (kind = 'dot')
      else (end = { x: vw * (0.3 + 0.2 * i), y: -1000 }), (kind = 'dot') // unknown dot: point up the page
      const c = clampToEdge(end, vw, vh)
      const a = startPoint(lines, c)
      t.path.setAttribute('d', arcPath(a, c))
      const name = nameOf(t.id)
      if (c.offscreen) {
        const deg = (c.angle * 180) / Math.PI
        t.arrow.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${deg.toFixed(1)})`)
        t.arrow.style.display = ''
        t.ring.style.display = 'none'
        const inward = c.y <= 30 ? 1 : c.y >= vh - 30 ? -1 : 0
        t.label.textContent = `${name} ${formatScore(t.score)}`
        t.label.setAttribute('x', (c.x + (c.x > vw / 2 ? -12 : 12)).toFixed(1))
        t.label.setAttribute('y', (c.y + (inward ? inward * 16 : 4)).toFixed(1))
        t.label.setAttribute('text-anchor', c.x > vw / 2 ? 'end' : 'start')
      } else {
        t.arrow.style.display = 'none'
        t.ring.style.display = ''
        t.ring.setAttribute('cx', c.x.toFixed(1))
        t.ring.setAttribute('cy', c.y.toFixed(1))
        t.label.textContent = formatScore(t.score)
        const left = kind === 'row'
        t.label.setAttribute('x', (c.x + (left ? -9 : 9)).toFixed(1))
        t.label.setAttribute('y', (c.y - 6).toFixed(1))
        t.label.setAttribute('text-anchor', left ? 'end' : 'start')
      }
    }
  }
  const schedule = (): void => {
    if (!raf) raf = requestAnimationFrame(layout)
  }

  const activate = (el: HTMLElement): void => {
    if (active === el) return
    deactivate()
    const p = byId.get(el.dataset.attn!)!
    active = el
    el.classList.add('is-active')
    threads = p.top.map((t) => {
      const st = scoreStyle(t.score)
      const g = svg('g', 'attn__thread')
      g.style.setProperty('--w', st.width.toFixed(2))
      g.style.setProperty('--o', st.opacity.toFixed(2))
      const path = svg('path', 'attn__arc')
      path.setAttribute('pathLength', '1')
      const arrow = svg('polygon', 'attn__arrow')
      arrow.setAttribute('points', '0,0 -9,-5 -9,5')
      const ring = svg('circle', 'attn__ring')
      ring.setAttribute('r', '3.5')
      const label = svg('text', 'attn__label')
      g.append(path, arrow, ring, label)
      root.append(g)
      const row = doc.querySelector<HTMLElement>(`[data-project-id="${CSS.escape(t.id)}"]`)
      row?.classList.add('is-attended')
      return { id: t.id, score: t.score, row, path, arrow, label, ring }
    })
    layout()
    if (reduced()) root.classList.add('is-drawn')
    else requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-drawn')))
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
  }

  function deactivate(): void {
    if (!active) return
    active.classList.remove('is-active')
    active = null
    for (const t of threads) t.row?.classList.remove('is-attended')
    threads = []
    root.replaceChildren()
    root.classList.remove('is-drawn')
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
  }

  const cleanups: Array<() => void> = []
  const on = <T extends EventTarget>(t: T, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn, opts)
    cleanups.push(() => t.removeEventListener(type, fn, opts))
  }

  for (const el of phrases) {
    on(el, 'pointerenter', (e) => {
      if ((e as PointerEvent).pointerType !== 'touch') activate(el)
    })
    on(el, 'pointerleave', (e) => {
      if ((e as PointerEvent).pointerType !== 'touch' && doc.activeElement !== el) deactivate()
    })
    on(el, 'pointerdown', (e) => {
      touchTap = (e as PointerEvent).pointerType === 'touch'
    })
    on(el, 'click', () => {
      if (!touchTap) return
      touchTap = false
      if (active === el) deactivate()
      else activate(el)
    })
    on(el, 'focus', () => {
      if (!touchTap) activate(el)
    })
    on(el, 'blur', () => {
      if (!touchTap) deactivate()
    })
  }
  // Escape clears; a tap anywhere else clears a latched touch selection.
  on(doc, 'keydown', (e) => {
    if ((e as KeyboardEvent).key !== 'Escape' || !active) return
    const el = active
    deactivate()
    if (doc.activeElement === el) el.blur()
  })
  on(doc, 'pointerdown', (e) => {
    if (active && (e as PointerEvent).pointerType === 'touch' && !(e.target as Element).closest?.('[data-attn]')) deactivate()
  })

  return () => {
    deactivate()
    for (const c of cleanups) c()
    root.remove()
  }
}
