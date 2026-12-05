/**
 * Work table hover preview: a 280x175 card that follows the cursor (pointer: fine only). It shows
 * the project's infrared halftone first, then cross-fades to the real screenshot ("noise →
 * signal"). Keyboard focus anchors the same card beside the row. Reduced motion: no follow, no
 * fade, the screenshot only. Touch: nothing; the row just links.
 */

export interface Box {
  x: number
  y: number
}

/** Card offset from the cursor (to the lower right) and the gap kept from the viewport edge. */
export const PREVIEW_OFFSET = 18
export const PREVIEW_MARGIN = 8
/** How long the halftone shows before the screenshot fades in. */
export const SIGNAL_DELAY_MS = 350

/**
 * Top-left of a `w`x`h` card near point (`px`, `py`) inside a `vw`x`vh` viewport: lower right of
 * the point by default, flipped to the other side when it would overflow, then clamped so it
 * stays `margin` px inside the viewport.
 */
export function clampPreview(
  px: number,
  py: number,
  w: number,
  h: number,
  vw: number,
  vh: number,
  offset = PREVIEW_OFFSET,
  margin = PREVIEW_MARGIN,
): Box {
  let x = px + offset
  let y = py + offset
  if (x + w > vw - margin) x = px - offset - w
  if (y + h > vh - margin) y = py - offset - h
  const clamp = (v: number, max: number) => Math.min(Math.max(v, margin), Math.max(margin, max))
  return { x: clamp(x, vw - w - margin), y: clamp(y, vh - h - margin) }
}

/**
 * Where the card sits next to a focused row (`rect` in viewport px): to the right of the row's
 * title area, vertically centred on the row, then clamped like the pointer case.
 */
export function anchorBeside(
  rect: { left: number; top: number; width: number; height: number },
  w: number,
  h: number,
  vw: number,
  vh: number,
  margin = PREVIEW_MARGIN,
): Box {
  const x = rect.left + Math.min(rect.width * 0.55, rect.width - w - margin)
  const y = rect.top + rect.height / 2 - h / 2
  const clamp = (v: number, max: number) => Math.min(Math.max(v, margin), Math.max(margin, max))
  return { x: clamp(x, vw - w - margin), y: clamp(y, vh - h - margin) }
}

export interface PreviewEntry {
  id: string
  /** e.g. "fig. 1a — argoes.app ↗" */
  caption: string
}

/** Caption figure letter for row index `i`: 0 → "1a", 1 → "1b", … */
export function figLetter(i: number): string {
  return `1${String.fromCharCode(97 + (i % 26))}`
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  n.className = className
  return n
}

/** Wires the preview card to the work list. Rows are `a.work__row[data-project-id]`. */
export function mountWorkPreview(list: HTMLElement, entries: ReadonlyMap<string, PreviewEntry>, base: string): () => void {
  const fine = matchMedia('(hover: hover) and (pointer: fine)')
  const reduceQ = matchMedia('(prefers-reduced-motion: reduce)')
  const card = el('div', 'preview')
  card.setAttribute('aria-hidden', 'true')
  const media = el('div', 'preview__media')
  const noise = el('img', 'preview__img preview__img--noise')
  const signal = el('img', 'preview__img preview__img--signal')
  for (const img of [noise, signal]) {
    img.alt = ''
    img.decoding = 'async'
    img.width = 280
    img.height = 175
  }
  const caption = el('p', 'preview__caption')
  media.append(noise, signal)
  card.append(media, caption)
  document.body.append(card)

  let current: string | null = null
  let mode: 'pointer' | 'focus' = 'pointer'
  let px = 0
  let py = 0
  let raf = 0
  let fadeTimer = 0
  const W = () => card.offsetWidth || 280
  const H = () => card.offsetHeight || 210

  function place(): void {
    raf = 0
    if (!current) return
    let b: Box
    const row = list.querySelector<HTMLElement>(`[data-project-id="${CSS.escape(current)}"]`)
    if ((mode === 'focus' || reduceQ.matches) && row) b = anchorBeside(row.getBoundingClientRect(), W(), H(), innerWidth, innerHeight)
    else b = clampPreview(px, py, W(), H(), innerWidth, innerHeight)
    card.style.transform = `translate3d(${Math.round(b.x)}px, ${Math.round(b.y)}px, 0)`
  }

  function schedule(): void {
    if (!raf) raf = requestAnimationFrame(place)
  }

  function show(id: string, how: 'pointer' | 'focus'): void {
    const entry = entries.get(id)
    if (!entry) return
    mode = how
    if (id !== current) {
      current = id
      window.clearTimeout(fadeTimer)
      card.classList.remove('is-signal')
      noise.src = `${base}previews/${id}-ht.webp`
      signal.src = `${base}previews/${id}.jpg`
      caption.textContent = entry.caption
      if (reduceQ.matches) card.classList.add('is-signal')
      else fadeTimer = window.setTimeout(() => card.classList.add('is-signal'), SIGNAL_DELAY_MS)
    }
    card.classList.add('is-shown')
    schedule()
  }

  function hide(): void {
    current = null
    window.clearTimeout(fadeTimer)
    card.classList.remove('is-shown', 'is-signal')
  }

  const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('a.work__row[data-project-id]') : null)

  function onMove(e: PointerEvent): void {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
    if (!fine.matches) return
    const row = rowOf(e.target)
    px = e.clientX
    py = e.clientY
    if (row?.dataset.projectId) show(row.dataset.projectId, 'pointer')
    else if (mode === 'pointer') hide()
    if (current && !reduceQ.matches) schedule()
  }
  function onLeave(): void {
    if (mode === 'pointer') hide()
  }
  function onFocusIn(e: FocusEvent): void {
    const row = rowOf(e.target)
    // Keyboard focus only: a mouse click also focuses the link.
    if (row?.dataset.projectId && row.matches(':focus-visible')) show(row.dataset.projectId, 'focus')
  }
  function onFocusOut(): void {
    if (mode === 'focus') hide()
  }
  function onScroll(): void {
    if (current && mode === 'focus') schedule()
    else if (current) hide() // the row moved out from under the cursor
  }

  list.addEventListener('pointermove', onMove)
  list.addEventListener('pointerleave', onLeave)
  list.addEventListener('focusin', onFocusIn)
  list.addEventListener('focusout', onFocusOut)
  window.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    list.removeEventListener('pointermove', onMove)
    list.removeEventListener('pointerleave', onLeave)
    list.removeEventListener('focusin', onFocusIn)
    list.removeEventListener('focusout', onFocusOut)
    window.removeEventListener('scroll', onScroll)
    cancelAnimationFrame(raf)
    window.clearTimeout(fadeTimer)
    card.remove()
  }
}
