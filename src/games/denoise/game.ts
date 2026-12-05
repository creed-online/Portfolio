// "Denoise me": the hero name bursts into infrared dots; sweep the brush over them to pull them
// home before t reaches 0. Loaded lazily by ./hook.ts on the first click of the name (or focus
// of the hidden "Play" button). One 2D canvas covers the h1; the h1 stays real text throughout
// (it only fades to a ghost while playing). Pure logic lives in ./logic.ts.

import {
  HOME_EPS,
  MAX_DOTS,
  brushInfluence,
  burstVelocities,
  createBestStore,
  desiredDotCount,
  easeStep,
  endLabel,
  sampleTargets,
  scatterPositions,
  signalPercent,
  tAt,
  tProgress,
} from './logic'

export interface StartOptions {
  /** prefers-reduced-motion: no burst, dots start scattered, no snap animation. */
  reduced: boolean
  /** Started from the keyboard: focus moves into the bar and back to `returnFocus` at the end. */
  fromKeyboard: boolean
  returnFocus?: HTMLElement | null
}

const CAP = Math.ceil(MAX_DOTS * 1.25)
const PULL_TAU = 0.4 // s: how long a dot keeps homing after the brush leaves it
const HOME_RATE = 10 // 1/s at full pull
const DAMP_TAU = 0.9 // s: velocity decay of the burst
const SNAP_MS = 600
const FADE_MS = 350
const END_LINGER_MS = 6000

const best = createBestStore(() => window.localStorage)

let current: { destroy(restoreFocus: boolean): void } | null = null

/** Starts (or restarts) the game on the hero name. */
export function startDenoise(name: HTMLElement, h1: HTMLElement, opts: StartOptions): void {
  current?.destroy(false)
  current = createGame(name, h1, opts)
}

/** Quits a running game, if any, and restores the name at once. */
export function quitDenoise(): void {
  current?.destroy(true)
}

function liveRegion(name: HTMLElement): HTMLElement {
  let el = name.querySelector<HTMLElement>('[data-denoise-live]')
  if (!el) {
    el = document.createElement('span')
    el.className = 'visually-hidden'
    el.setAttribute('aria-live', 'polite')
    el.dataset.denoiseLive = ''
    name.append(el)
  }
  return el
}

function ringEl(name: HTMLElement): HTMLElement {
  let el = name.querySelector<HTMLElement>('[data-denoise-ring]')
  if (!el) {
    el = document.createElement('span')
    el.className = 'denoise-ring'
    el.dataset.denoiseRing = ''
    el.setAttribute('aria-hidden', 'true')
    name.append(el)
  }
  return el
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/**
 * Draws the h1's words (with their real computed fonts, positioned from Range rects) and the
 * full stop into an offscreen canvas of the h1's CSS size, and returns its pixels.
 */
function rasterName(h1: HTMLElement, w: number, h: number): Uint8ClampedArray {
  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const ctx = off.getContext('2d', { willReadFrequently: true })
  if (!ctx || w === 0 || h === 0) return new Uint8ClampedArray(w * h * 4)
  const base = h1.getBoundingClientRect()
  ctx.fillStyle = '#000'
  ctx.textBaseline = 'alphabetic'
  const range = document.createRange()
  const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement
    if (!parent) continue
    const cs = getComputedStyle(parent)
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing
    for (const m of node.data.matchAll(/\S+/g)) {
      range.setStart(node, m.index)
      range.setEnd(node, m.index + m[0].length)
      const r = range.getClientRects()[0]
      if (!r) continue
      const mt = ctx.measureText(m[0])
      const asc = mt.fontBoundingBoxAscent
      const desc = mt.fontBoundingBoxDescent
      const y = r.top - base.top + (r.height - (asc + desc)) / 2 + asc
      ctx.fillText(m[0], r.left - base.left, y)
    }
  }
  const stop = h1.querySelector('.hero__stop')
  if (stop) {
    const r = stop.getBoundingClientRect()
    ctx.fillRect(r.left - base.left, r.top - base.top, r.width, r.height)
  }
  return ctx.getImageData(0, 0, w, h).data
}

function createGame(name: HTMLElement, h1: HTMLElement, opts: StartOptions) {
  const { reduced } = opts
  const ac = new AbortController()
  const sig = { signal: ac.signal }
  let destroyed = false
  let raf = 0
  let phase: 'load' | 'play' | 'snap' | 'end' = 'load'
  const timers: number[] = []

  // ---- dot state (typed arrays, allocated once) ----
  const pos = new Float32Array(CAP * 2)
  const vel = new Float32Array(CAP * 2)
  const tgt = new Float32Array(CAP * 2)
  const from = new Float32Array(CAP * 2)
  const pull = new Float32Array(CAP)
  const home = new Uint8Array(CAP)
  let n = 0
  let w = 0
  let h = 0
  let dotR = 2
  let scale = 1

  // ---- DOM ----
  name.dataset.denoise = 'play'
  const canvas = el('canvas', 'denoise-canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const ctx = canvas.getContext('2d')
  const ring = ringEl(name)
  const bar = el('div', 'denoise-bar')
  bar.tabIndex = -1
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', 'Denoise game')
  const row1 = el('div', 'denoise-bar__row')
  const chip = el('span', 'denoise-bar__chip', 't = 1000')
  chip.setAttribute('aria-hidden', 'true')
  row1.append(el('span', '', 't = 1000'), chip, el('span', '', 't = 0'))
  row1.firstElementChild?.setAttribute('aria-hidden', 'true')
  row1.lastElementChild?.setAttribute('aria-hidden', 'true')
  const track = el('div', 'denoise-bar__track')
  track.setAttribute('aria-hidden', 'true')
  const fill = el('div', 'denoise-bar__fill')
  track.append(fill)
  const row3 = el('div', 'denoise-bar__row denoise-bar__row--meta')
  const label = el('span', 'denoise-bar__label', 'signal 0%')
  const right = el('span', 'denoise-bar__right')
  const esc = el('span', 'denoise-bar__esc', 'esc to quit')
  right.append(esc)
  row3.append(label, right)
  bar.append(row1, track, row3)
  name.append(canvas, bar)
  const live = liveRegion(name)
  live.textContent = 'Denoise game started. Sweep the pointer over the name to pull the dots home before t reaches 0. Escape quits.'
  if (opts.fromKeyboard) bar.focus({ preventScroll: true })

  // ---- brush ----
  const brushD = Math.round(Math.min(120, Math.max(72, window.innerWidth * 0.2)))
  const brushR = brushD / 2
  let bx = -1e4
  let by = -1e4
  let brushOn = false
  let touchDown = false

  function layout(): void {
    w = h1.offsetWidth
    h = h1.offsetHeight
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.style.left = `${h1.offsetLeft}px`
    canvas.style.top = `${h1.offsetTop}px`
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    canvas.width = Math.max(1, Math.round(w * dpr))
    canvas.height = Math.max(1, Math.round(h * dpr))
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    scale = Math.max(0.35, Math.hypot(w, h) / 1000)
  }

  /** (Re)samples targets for the current h1 box. On a rebuild, keeps progress where it can. */
  function build(rebuild: boolean): void {
    const oldW = w
    const oldH = h
    const oldN = n
    layout()
    const t = sampleTargets(rasterName(h1, w, h), w, h, desiredDotCount(w, h))
    n = Math.min(CAP, t.count)
    tgt.set(t.xy.subarray(0, n * 2))
    dotR = Math.min(4, Math.max(1.2, t.step * 0.46))
    const seed = (Date.now() ^ 0x9e3779b9) >>> 0
    if (!rebuild) {
      if (reduced) {
        scatterPositions(n, seed, w, h, pos)
        vel.fill(0)
      } else {
        pos.set(tgt.subarray(0, n * 2))
        burstVelocities(n, seed, 560 * scale, vel)
      }
      pull.fill(0)
      home.fill(0)
      return
    }
    const sx = oldW > 0 ? w / oldW : 1
    const sy = oldH > 0 ? h / oldH : 1
    for (let i = 0; i < n; i++) {
      if (i < oldN) {
        if (home[i]) {
          pos[i * 2] = tgt[i * 2]
          pos[i * 2 + 1] = tgt[i * 2 + 1]
        } else {
          pos[i * 2] = Math.min(w, pos[i * 2] * sx)
          pos[i * 2 + 1] = Math.min(h, pos[i * 2 + 1] * sy)
        }
      } else {
        home[i] = 0
        pull[i] = 0
        vel[i * 2] = vel[i * 2 + 1] = 0
      }
    }
    if (n > oldN) scatterPositions(n - oldN, seed, w, h, pos.subarray(oldN * 2))
  }

  // ---- loop ----
  let last = 0
  let elapsed = 0
  let shownT = -1
  let shownSignal = -1
  let needRebuild = false
  let snapStart = 0
  let snapMs = SNAP_MS

  function step(dt: number): void {
    const decay = Math.exp(-dt / PULL_TAU)
    const damp = Math.exp(-dt / DAMP_TAU)
    const kick = reduced ? 0 : 40 * scale * Math.sqrt(dt) * 3.46
    const lockSq = (HOME_EPS * 0.75) ** 2
    for (let i = 0; i < n; i++) {
      if (home[i]) continue
      const ix = i * 2
      const iy = ix + 1
      let x = pos[ix]
      let y = pos[iy]
      const tx = tgt[ix]
      const ty = tgt[iy]
      let p = pull[i] * decay
      if (brushOn) {
        const inf = brushInfluence(x - bx, y - by, brushR)
        if (inf > p) p = inf
      }
      pull[i] = p
      if (!reduced) {
        let vx = (vel[ix] + (Math.random() - 0.5) * kick) * damp
        let vy = (vel[iy] + (Math.random() - 0.5) * kick) * damp
        x += vx * dt * (1 - p)
        y += vy * dt * (1 - p)
        if (x < 0) {
          x = -x
          vx = -vx
        } else if (x > w) {
          x = 2 * w - x
          vx = -vx
        }
        if (y < 0) {
          y = -y
          vy = -vy
        } else if (y > h) {
          y = 2 * h - y
          vy = -vy
        }
        vel[ix] = vx * (1 - p)
        vel[iy] = vy * (1 - p)
      }
      if (p > 0.001) {
        x = easeStep(x, tx, HOME_RATE * p, dt)
        y = easeStep(y, ty, HOME_RATE * p, dt)
      }
      const dx = x - tx
      const dy = y - ty
      // Only the brush brings a dot home (the burst starts every dot on its target).
      if (p > 0.01 && dx * dx + dy * dy <= lockSq) {
        home[i] = 1
        x = tx
        y = ty
      }
      pos[ix] = x
      pos[iy] = y
    }
  }

  function draw(redUntilHome: boolean): void {
    if (!ctx) return
    ctx.clearRect(0, 0, w, h)
    const jit = reduced || phase !== 'play' ? 0 : 0.5
    const TAU = Math.PI * 2
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath()
      for (let i = 0; i < n; i++) {
        const inked = home[i] === 1 || (!redUntilHome && pull[i] > 0.5)
        if (inked !== (pass === 0)) continue
        let x = pos[i * 2]
        let y = pos[i * 2 + 1]
        if (home[i] && jit) {
          x += (Math.random() - 0.5) * jit
          y += (Math.random() - 0.5) * jit
        }
        ctx.moveTo(x + dotR, y)
        ctx.arc(x, y, dotR, 0, TAU)
      }
      ctx.fillStyle = pass === 0 ? '#121212' : '#ff2e4d'
      ctx.fill()
    }
  }

  function updateBar(t: number, signal: number): void {
    if (t !== shownT) {
      shownT = t
      chip.textContent = `t = ${t}`
      fill.style.transform = `scaleX(${tProgress(t)})`
    }
    if (signal !== shownSignal) {
      shownSignal = signal
      label.textContent = `signal ${signal}%`
    }
  }

  function frame(now: number): void {
    raf = requestAnimationFrame(frame)
    const real = last ? now - last : 0
    last = now
    // Physics steps are capped for stability; the clock follows real time (minus long gaps such
    // as a hidden tab, where rAF stops).
    const dt = Math.min(0.05, real / 1000)
    if (phase === 'play') {
      if (needRebuild) {
        needRebuild = false
        build(true)
      }
      elapsed += Math.min(250, real)
      step(dt)
      const t = tAt(elapsed)
      updateBar(t, signalPercent(pos, tgt, n))
      draw(false)
      if (t === 0) finish(now)
    } else if (phase === 'snap') {
      const k = snapMs > 0 ? Math.min(1, (now - snapStart) / snapMs) : 1
      const e = 1 - (1 - k) ** 3
      for (let i = 0; i < n * 2; i++) pos[i] = from[i] + (tgt[i] - from[i]) * e
      draw(k < 0.6)
      if (k >= 1) endState()
    }
  }

  function finish(now: number): void {
    const score = signalPercent(pos, tgt, n)
    const { best: top } = best.record(score)
    phase = 'snap'
    snapStart = now
    snapMs = reduced ? 0 : SNAP_MS
    from.set(pos.subarray(0, n * 2))
    brushOn = false
    ring.classList.remove('is-on', 'is-brush')
    canvas.style.cursor = 'auto'
    chip.textContent = `signal ${score}%`
    fill.style.transform = 'scaleX(1)'
    label.textContent = endLabel(top, score)
    live.textContent = `Time. Signal ${score}%. ${endLabel(top, score)}`
  }

  function endState(): void {
    phase = 'end'
    cancelAnimationFrame(raf)
    raf = 0
    name.dataset.denoise = 'end'
    canvas.classList.add('is-fading')
    timers.push(window.setTimeout(() => canvas.remove(), reduced ? 0 : FADE_MS + 50))
    const again = el('button', 'denoise-btn', '↻ again')
    again.type = 'button'
    const done = el('button', 'denoise-btn denoise-btn--done', 'done')
    done.type = 'button'
    again.addEventListener('click', () => startDenoise(name, h1, { ...opts, fromKeyboard: opts.fromKeyboard || again.matches(':focus-visible') }), sig)
    done.addEventListener('click', () => destroy(true), sig)
    right.replaceChildren(again, done)
    bar.classList.add('is-end')
    if (opts.fromKeyboard) again.focus({ preventScroll: true })
    // Fade the bar after a while, but not out from under a pointer or keyboard focus.
    const linger = () => {
      if (destroyed) return
      if (bar.matches(':hover') || bar.contains(document.activeElement)) {
        timers.push(window.setTimeout(linger, 1000))
        return
      }
      bar.classList.add('is-leaving')
      timers.push(window.setTimeout(() => destroy(false), reduced ? 0 : 320))
    }
    timers.push(window.setTimeout(linger, END_LINGER_MS))
  }

  function destroy(restoreFocus: boolean): void {
    if (destroyed) return
    destroyed = true
    ac.abort()
    cancelAnimationFrame(raf)
    for (const id of timers) window.clearTimeout(id)
    io?.disconnect()
    ro?.disconnect()
    const hadFocus = bar.contains(document.activeElement)
    canvas.remove()
    bar.remove()
    ring.classList.remove('is-on', 'is-brush')
    delete name.dataset.denoise
    // Keyboard players get focus back on the Play button; pointer players are left alone.
    if (restoreFocus && hadFocus && opts.fromKeyboard) opts.returnFocus?.focus({ preventScroll: true })
    if (current === handle) current = null
  }

  // ---- input ----
  function moveBrush(e: PointerEvent): void {
    const r = canvas.getBoundingClientRect()
    bx = e.clientX - r.left
    by = e.clientY - r.top
    const near = bx > -brushR && by > -brushR && bx < r.width + brushR && by < r.height + brushR
    brushOn = phase === 'play' && near && (e.pointerType === 'mouse' || touchDown)
    ring.style.setProperty('--d', `${brushD}px`)
    ring.style.transform = `translate(${bx + h1.offsetLeft}px, ${by + h1.offsetTop}px)`
    ring.classList.toggle('is-on', brushOn)
    ring.classList.toggle('is-brush', brushOn)
  }
  window.addEventListener('pointermove', moveBrush, { passive: true, signal: ac.signal })
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse') touchDown = true
      moveBrush(e)
    },
    sig,
  )
  const lift = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return
    touchDown = false
    brushOn = false
    ring.classList.remove('is-on')
  }
  window.addEventListener('pointerup', lift, sig)
  window.addEventListener('pointercancel', lift, sig)
  document.documentElement.addEventListener(
    'pointerleave',
    () => {
      brushOn = false
      ring.classList.remove('is-on')
    },
    sig,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') destroy(true)
    },
    sig,
  )

  // Scrolling the hero out of view quits.
  const hero = name.closest('.hero') ?? name
  const io =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          if (entries.some((en) => !en.isIntersecting)) destroy(false)
        })
  io?.observe(hero)
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
          if (phase === 'play' && (h1.offsetWidth !== w || h1.offsetHeight !== h)) needRebuild = true
        })

  const handle = { destroy }

  // Fonts first: the targets are rasterised with the h1's own font.
  void (async () => {
    try {
      await document.fonts.ready
    } catch {
      /* draw with whatever is loaded */
    }
    if (destroyed) return
    build(false)
    if (n === 0) {
      destroy(true)
      return
    }
    phase = 'play'
    ro?.observe(h1)
    raf = requestAnimationFrame(frame)
  })()

  return handle
}
