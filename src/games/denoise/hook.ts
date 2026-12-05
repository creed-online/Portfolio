// "Denoise me" entry point, loaded with the page: tiny on purpose. It shows a small ring brush
// over the name on hover (fine pointers only), unhides the keyboard "Play" button, and loads
// the game itself (./game.ts) with a dynamic import on the first click of the name or the
// first focus of the button.
//
// Markup (index.html), inside .hero__name:
//   <h1 id="hero-title" class="hero__title">…</h1>
//   <button type="button" class="denoise-play" data-denoise-play hidden>Play: denoise my name</button>

import { prefersReducedMotion } from '../../utils/motion'
import './denoise.css'

type GameModule = typeof import('./game')

/** Pixels the pointer may travel between press and click before it counts as a drag, not a click. */
const CLICK_SLOP = 6

export function initDenoiseHook(): void {
  const name = document.querySelector<HTMLElement>('.hero__name')
  const h1 = name?.querySelector<HTMLElement>('.hero__title')
  if (!name || !h1) return
  const play = name.parentElement?.querySelector<HTMLButtonElement>('[data-denoise-play]') ?? null

  let mod: Promise<GameModule> | null = null
  const load = (): Promise<GameModule> =>
    (mod ??= import('./game').catch((err: unknown) => {
      mod = null // let a later attempt retry
      throw err
    }))
  const start = (fromKeyboard: boolean) =>
    load()
      .then((m) => m.startDenoise(name, h1, { reduced: prefersReducedMotion(), fromKeyboard, returnFocus: play }))
      .catch((err: unknown) => console.error(err))

  if (play) {
    play.hidden = false
    play.addEventListener('focus', () => void load().catch(() => {}), { once: true })
    // detail 0: activated from the keyboard (Enter / Space), not a pointer click.
    play.addEventListener('click', (e) => void start(e.detail === 0))
  }

  // Click the name to play. Not under reduced motion (the Play button still opts in), not when
  // the click ends a text selection or a drag, and never when it lands on a link.
  let downX = 0
  let downY = 0
  h1.addEventListener('pointerdown', (e) => {
    downX = e.clientX
    downY = e.clientY
  })
  h1.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (e.target instanceof Element && e.target.closest('a')) return
    if ((window.getSelection()?.toString() ?? '').trim() !== '') return
    if (e.detail > 0 && Math.hypot(e.clientX - downX, e.clientY - downY) > CLICK_SLOP) return
    if (prefersReducedMotion() || name.dataset.denoise === 'play') return
    void start(false)
  })

  // Hover hint: the brush itself, small, following the cursor over the name.
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
  let ring: HTMLElement | null = null
  const hide = () => {
    name.classList.remove('is-denoise-armed')
    if (ring && name.dataset.denoise !== 'play') ring.classList.remove('is-on')
  }
  h1.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches || prefersReducedMotion() || name.dataset.denoise === 'play') {
      hide()
      return
    }
    if (!ring) {
      ring = name.querySelector<HTMLElement>('[data-denoise-ring]')
      if (!ring) {
        ring = document.createElement('span')
        ring.className = 'denoise-ring'
        ring.dataset.denoiseRing = ''
        ring.setAttribute('aria-hidden', 'true')
        name.append(ring)
      }
    }
    const r = name.getBoundingClientRect()
    ring.style.removeProperty('--d')
    ring.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`
    ring.classList.add('is-on')
    name.classList.add('is-denoise-armed')
  })
  h1.addEventListener('pointerleave', hide)
}
