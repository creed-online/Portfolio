// Hero scale as a slider: drag the "noise → signal" chip along the line to scrub the portrait
// between noise (t = 1000, left) and signal (t = 0, right). The chip follows the portrait's
// autoplay and "Re-run denoise"; grabbing it stops autoplay. Pure logic lives in ./scale.
//
// Markup (index.html):
//   <div class="scale" data-scale role="img" aria-label="...">
//     <span class="scale__end">t = 1000</span>
//     <span class="scale__track" data-scale-track>
//       <span class="scale__dots"></span> <span class="scale__line"></span>
//       <span class="scale__tag" data-scale-thumb>noise → signal</span>
//       <span class="scale__hint" data-scale-hint hidden>drag to denoise</span>
//     </span>
//     <span class="scale__end">t = 0</span>
//   </div>
//
// It only becomes a slider while the portrait is live (WebGL dots). Loading, no WebGL or a
// lost context leave (or put back) the static, decorative scale.

import type { PortraitHandle, PortraitState } from '../portrait'
import { T_MAX, keyStep, pointerToT, progressToPos, progressToT, tToProgress, thumbText, valueText } from './scale'

export const SLIDER_LABEL = 'Denoise the portrait'
/** Keyboard: announce the caption once the keys have been idle this long. */
const KEY_SETTLE_MS = 700

export interface ScrubHandle {
  dispose(): void
}

type Portrait = Pick<PortraitHandle, 'setProgress' | 'onProgress' | 'quietStatus'>

export function mountScrub(root: HTMLElement, portrait: Portrait): ScrubHandle {
  const track = root.querySelector<HTMLElement>('[data-scale-track]')
  const thumb = root.querySelector<HTMLElement>('[data-scale-thumb]')
  const hint = root.querySelector<HTMLElement>('[data-scale-hint]')
  if (!track || !thumb) return { dispose() {} }

  const staticRole = root.getAttribute('role')
  const staticLabel = root.getAttribute('aria-label')
  const staticText = thumb.textContent ?? ''
  const ac = new AbortController()
  const on = <E extends Event>(t: EventTarget, type: string, fn: (e: E) => void) =>
    t.addEventListener(type, fn as EventListener, { signal: ac.signal })

  let live = false
  let playing = false
  let interacted = false
  let shownT = -1
  let pending: number | null = null
  let raf = 0
  let quiet = false
  let settleTimer = 0
  let drag: { id: number; offset: number; deferred: boolean; moved: boolean } | null = null

  function render(p: number): void {
    root.style.setProperty('--pos', progressToPos(p).toFixed(4))
    const t = progressToT(p)
    if (t === shownT) return
    shownT = t
    thumb!.textContent = thumbText(t)
    thumb!.setAttribute('aria-valuenow', String(t))
    thumb!.setAttribute('aria-valuetext', valueText(t))
  }

  function setLive(next: boolean): void {
    if (next === live) return
    live = next
    root.classList.toggle('is-live', next)
    if (next) {
      root.removeAttribute('role')
      root.removeAttribute('aria-label')
      thumb!.removeAttribute('aria-hidden')
      thumb!.setAttribute('role', 'slider')
      thumb!.setAttribute('tabindex', '0')
      thumb!.setAttribute('aria-label', SLIDER_LABEL)
      thumb!.setAttribute('aria-valuemin', '0')
      thumb!.setAttribute('aria-valuemax', String(T_MAX))
      thumb!.setAttribute('aria-orientation', 'horizontal')
      if (hint && !interacted) hint.hidden = false
    } else {
      endDrag()
      if (staticRole) root.setAttribute('role', staticRole)
      if (staticLabel) root.setAttribute('aria-label', staticLabel)
      root.style.removeProperty('--pos')
      for (const a of ['role', 'tabindex', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow',
        'aria-valuetext', 'aria-orientation']) thumb!.removeAttribute(a)
      thumb!.setAttribute('aria-hidden', 'true')
      thumb!.textContent = staticText
      shownT = -1
      if (hint) hint.hidden = true
    }
  }

  const unsubscribe = portrait.onProgress((p: number, s: PortraitState) => {
    playing = s.playing
    setLive(s.mode === 'live')
    if (live) render(p)
  })

  function flush(): void {
    raf = 0
    if (pending === null) return
    const t = pending
    pending = null
    // Unchanged and not autoplaying: nothing to draw.
    if (t !== shownT || playing) portrait.setProgress(tToProgress(t))
  }

  /** User input: hide the hint, then drive the portrait (at most once a frame). */
  function commit(t: number): void {
    if (!interacted) {
      interacted = true
      hint?.classList.add('is-gone')
    }
    // The caption follows visibly but stays out of aria-live until the input settles.
    if (!quiet) {
      quiet = true
      portrait.quietStatus(true)
    }
    clearTimeout(settleTimer)
    if (!drag) settleTimer = window.setTimeout(settle, KEY_SETTLE_MS)
    pending = t
    if (!raf) raf = requestAnimationFrame(flush)
  }

  /** Input is done: apply what's pending now, then announce the caption once. */
  function settle(): void {
    clearTimeout(settleTimer)
    if (!quiet) return
    if (raf) {
      cancelAnimationFrame(raf)
      flush()
    }
    quiet = false
    portrait.quietStatus(false)
  }

  const tAt = (clientX: number, offset: number) =>
    pointerToT(clientX, track.getBoundingClientRect(), thumb.offsetWidth, offset)

  function endDrag(): void {
    if (!drag) return
    if (track!.hasPointerCapture?.(drag.id)) track!.releasePointerCapture(drag.id)
    drag = null
    root.classList.remove('is-dragging')
    settle()
  }

  on<PointerEvent>(track, 'pointerdown', (e) => {
    if (!live || drag || (e.pointerType === 'mouse' && e.button !== 0)) return
    const r = thumb.getBoundingClientRect()
    const onThumb = e.clientX >= r.left && e.clientX <= r.right
    // Grabbing the chip keeps it under the pointer; pressing the track jumps there.
    const offset = onThumb ? e.clientX - (r.left + r.width / 2) : 0
    // A touch on the bare track may turn into a page scroll (touch-action: pan-y), so that tap
    // only jumps when it ends without the browser taking it over. Anything else applies now
    // (grabbing the chip stops autoplay right away).
    const deferred = e.pointerType === 'touch' && !onThumb
    drag = { id: e.pointerId, offset, deferred, moved: false }
    try {
      track.setPointerCapture(e.pointerId)
    } catch {
      // not capturable (synthetic pointer): moves on the track still work
    }
    root.classList.add('is-dragging')
    // Pressing the chip focuses it natively; pressing the bare track moves focus to the chip
    // without a keyboard focus ring (the mousedown below keeps it there).
    if (!thumb.contains(e.target as Node)) thumb.focus({ preventScroll: true, focusVisible: false })
    if (!deferred) commit(tAt(e.clientX, offset))
  })
  on<MouseEvent>(track, 'mousedown', (e) => {
    if (live && !thumb.contains(e.target as Node)) e.preventDefault() // don't blur the chip
  })
  on<PointerEvent>(track, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    drag.moved = true
    commit(tAt(e.clientX, drag.offset))
  })
  on<PointerEvent>(track, 'pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    if (drag.deferred && !drag.moved) commit(tAt(e.clientX, 0))
    endDrag()
  })
  on<PointerEvent>(track, 'pointercancel', (e) => {
    if (drag && e.pointerId === drag.id) endDrag()
  })
  on<PointerEvent>(track, 'lostpointercapture', (e) => {
    if (drag && e.pointerId === drag.id) endDrag()
  })

  on<KeyboardEvent>(thumb, 'keydown', (e) => {
    if (!live || e.altKey || e.ctrlKey || e.metaKey) return
    const next = keyStep(e.key, e.shiftKey, pending ?? (shownT < 0 ? T_MAX : shownT))
    if (next === null) return
    e.preventDefault()
    commit(next)
  })

  return {
    dispose() {
      unsubscribe()
      cancelAnimationFrame(raf)
      clearTimeout(settleTimer)
      if (quiet) portrait.quietStatus(false)
      setLive(false)
      ac.abort()
    },
  }
}
