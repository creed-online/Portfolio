import {
  arcPath, attnReduce, clampToEdge, describeRelated, formatScore, initialAttnState, rowEnd, scoreStyle, separateLabels,
  startPoint, strongMatches,
  type AttentionData, type AttentionPhrase, type AttnEvent, type AttnState, type Box, type LabelSlot, type Pt,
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
  let state: AttnState = initialAttnState
  const descs: HTMLElement[] = []

  const nameOf = (id: string) => deps.titles.get(id) ?? id

  for (const el of phrases) {
    const p = byId.get(el.dataset.attn!)!
    el.classList.add('attn')
    el.tabIndex = 0
    // aria-description is not announced by many screen readers; a hidden node via aria-describedby is.
    const related = describeRelated(strongMatches(p.top).map((t) => nameOf(t.id)))
    if (related) {
      const d = doc.createElement('span')
      d.id = `attn-desc-${p.id}`
      d.className = 'visually-hidden'
      d.textContent = `(${related})`
      doc.body.append(d)
      descs.push(d)
      el.setAttribute('aria-describedby', d.id)
    }
  }

  const layout = (): void => {
    raf = 0
    if (!active) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    // Read phase: every measurement before any write.
    const lines: Box[] = Array.from(active.getClientRects())
    const plan = threads.map((t, i) => {
      // Prefer the row when it is on screen, then a visible dot, then whichever exists off screen.
      let end: Pt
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
      return { t, kind, c: clampToEdge(end, vw, vh) }
    })
    // Off-screen labels that clamp to the same edge are stacked apart.
    const slots: LabelSlot[] = plan.map(({ c }) => ({
      x: c.x + (c.x > vw / 2 ? -12 : 12),
      y: c.y + (c.y <= 30 ? 16 : c.y >= vh - 30 ? -16 : 4),
      dir: c.y >= vh - 30 ? -1 : 1,
    }))
    const ys = separateLabels(slots)

    // Write phase.
    let liveDot = false
    for (const [i, { t, kind, c }] of plan.entries()) {
      const a = startPoint(lines, c)
      t.path.setAttribute('d', arcPath(a, c))
      const name = nameOf(t.id)
      if (c.offscreen) {
        const deg = (c.angle * 180) / Math.PI
        t.arrow.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)}) rotate(${deg.toFixed(1)})`)
        t.arrow.style.display = ''
        t.ring.style.display = 'none'
        t.label.textContent = `${name} ${formatScore(t.score)}`
        t.label.setAttribute('x', slots[i].x.toFixed(1))
        t.label.setAttribute('y', ys[i].toFixed(1))
        t.label.setAttribute('text-anchor', c.x > vw / 2 ? 'end' : 'start')
      } else {
        if (kind === 'dot') liveDot = true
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
    // Fig. 1 sways when idle, so its dots move without any scroll or resize: follow them while one is in use.
    if (liveDot) raf = requestAnimationFrame(layout)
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
    threads = strongMatches(p.top).map((t) => {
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

  const byEl = new Map<HTMLElement, string>(phrases.map((el) => [el, el.dataset.attn!]))
  const dispatch = (e: AttnEvent): void => {
    const next = attnReduce(state, e)
    const prevActive = state.active
    state = next
    if (next.active === prevActive) return
    const el = phrases.find((x) => byEl.get(x) === next.active)
    if (el) activate(el)
    else deactivate()
  }
  const isTouch = (e: Event) => (e as PointerEvent).pointerType === 'touch'

  for (const el of phrases) {
    const id = byEl.get(el)!
    on(el, 'pointerenter', (e) => dispatch({ type: 'enter', id, touch: isTouch(e) }))
    on(el, 'pointerleave', (e) => dispatch({ type: 'leave', id, touch: isTouch(e), focused: doc.activeElement === el }))
    on(el, 'pointerdown', (e) => dispatch({ type: 'down', id, touch: isTouch(e) }))
    on(el, 'pointercancel', () => dispatch({ type: 'cancel' }))
    on(el, 'click', () => dispatch({ type: 'click', id }))
    on(el, 'focus', () => dispatch({ type: 'focus', id }))
    on(el, 'blur', () => dispatch({ type: 'blur', id }))
  }
  // Escape clears; a tap anywhere else clears a latched touch selection.
  on(doc, 'keydown', (e) => {
    if ((e as KeyboardEvent).key !== 'Escape') return dispatch({ type: 'key' })
    const el = active
    dispatch({ type: 'escape' })
    if (el && doc.activeElement === el) el.blur()
  })
  on(doc, 'pointerdown', (e) => {
    if (!(e.target as Element).closest?.('[data-attn]')) dispatch({ type: 'outsideDown', touch: isTouch(e) })
  })

  return () => {
    deactivate()
    for (const c of cleanups) c()
    root.remove()
    for (const d of descs) d.remove()
  }
}
