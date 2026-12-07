// Hero portrait: infrared halftone dots fly in from 3D noise, assemble into the photo, then
// cross-fade to the crisp halftone. A hover "denoise lens" shows the original photo.
//
// DOM contract (the shell builds this; anything missing is created):
//
//   <figure id="portrait">
//     <button type="button" class="portrait-frame" aria-pressed="false" aria-label="...">
//       <span class="portrait-tag">FIG. 0</span>          <!-- optional, created if absent -->
//     </button>
//     <figcaption>
//       <span data-portrait-status></span>                <!-- "2,904 dots · t = 0 · denoised" -->
//       <span data-portrait-hint></span>                  <!-- lens hint -->
//       <button type="button" data-portrait-replay>↻ Re-run denoise</button>
//     </figcaption>
//   </figure>
//
// The frame (`.portrait-frame` or `[data-portrait-frame]`) owns the size, border and aspect
// ratio (341 / 519). If it isn't a <button>, a full-size button is created inside it and the
// frame's children move into that. Layers are inserted at the start of the button (crisp img,
// canvas, original img, lens ring, lens tag), so the FIG. 0 tag stays on top.

import {
  BufferAttribute,
  BufferGeometry,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import {
  FLAT, cardTransform, cardShadow, easeTilt, flySwing, tiltEnabled, tiltFromOrientation, tiltFromPointer,
  tiltSettled, type Tilt,
} from './depth'
import { makeScatter, parseDots, type DotGrid, type DotsFile } from './dots'
import { LENS, defaultCentre, lensView, localPoint, type LensState } from './lens'
import { fragmentShader, vertexShader } from './shaders'
import { TIMING, TOTAL, Timeline, crispOpacity, progressToT, statusText } from './timeline'

export interface PortraitOptions {
  /** Folder with the portrait assets. Default `${import.meta.env.BASE_URL}portrait/`. */
  assetBase?: string
  /** Use this grid instead of fetching portrait-dots.json. */
  dots?: DotsFile
  /** Play once when the frame first enters the viewport. Default true. */
  autoplay?: boolean
  /** Default: the prefers-reduced-motion media query. */
  reducedMotion?: boolean
  /** Seed for the noise positions and delays. */
  seed?: number
  /** Accessible name for the frame, if it has none. */
  label?: string
}

/**
 * loading: no dots yet (setProgress is remembered). live: WebGL dots, scrubbable.
 * static: fell back to the crisp image (no WebGL, no data, context lost); progress is fixed at 1.
 */
export type PortraitMode = 'loading' | 'live' | 'static'

export interface PortraitState {
  /** True while autoplay / replay is animating. */
  playing: boolean
  mode: PortraitMode
}

export type ProgressListener = (p: number, state: PortraitState) => void

export interface PortraitHandle {
  dispose(): void
  /** 0 = noise, 1 = assembled. Takes over from autoplay (for scroll-driving and scrubbing). */
  setProgress(p: number): void
  /** Back to noise and play again. */
  replay(): void
  /** Current progress, 0 = noise, 1 = assembled. */
  progress(): number
  /**
   * Called with the progress whenever it changes (every autoplay frame, every setProgress) and
   * when the mode changes. Also called once right away. Returns an unsubscribe function.
   */
  onProgress(cb: ProgressListener): () => void
  /**
   * Keep the caption out of aria-live (e.g. while the visitor drags a scrubber). The visible
   * text still updates; turning it back off announces the final text once. Autoplay is always
   * quiet until it finishes.
   */
  quietStatus(quiet: boolean): void
}

const INK = '#121212'
const PAPER = '#EFECE6'
const MONO = "'IBM Plex Mono', ui-monospace, monospace"
const LAYER = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'
const DEFAULT_LABEL =
  'Portrait drawn in infrared halftone dots. Press to show the original photo.'

interface GL {
  renderer: WebGLRenderer
  scene: Scene
  camera: OrthographicCamera
  geometry: BufferGeometry
  material: ShaderMaterial
}

function prefersReduced(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css: string,
  created: Element[],
  text?: string,
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  n.style.cssText = css
  if (text) n.textContent = text
  created.push(n)
  return n
}

function createGL(grid: DotGrid, seed: number): GL | null {
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true })
    if (!context) return null
    const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: false, premultipliedAlpha: true })
    renderer.setClearColor(0x000000, 0)

    const { count, targets, sizes, depths } = grid
    const scatter = makeScatter(count, seed)
    const position = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      position[i * 3] = targets[i * 2]
      position[i * 3 + 1] = targets[i * 2 + 1]
      position[i * 3 + 2] = depths[i]
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(position, 3))
    geometry.setAttribute('aStart', new BufferAttribute(scatter.starts, 3))
    geometry.setAttribute('aSize', new BufferAttribute(sizes, 1))
    geometry.setAttribute('aDelay', new BufferAttribute(scatter.delays, 1))
    geometry.setAttribute('aPhase', new BufferAttribute(scatter.phases, 1))

    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uWidthPx: { value: 1 },
        uFocal: { value: 2 },
        uFly: { value: TIMING.fly },
        uFadeAfter: { value: TIMING.fadeAfter },
        uFade: { value: TIMING.fade },
        uOpacity: { value: TIMING.dotOpacity },
        uStartScale: { value: TIMING.startScale },
        uAspect: { value: grid.aspect },
        uRot: { value: new Vector2(0, 0) },
        // Raw sRGB #FF2E4D: the shader writes it as-is, matching the CSS colour.
        uColor: { value: new Vector3(1, 0x2e / 255, 0x4d / 255) },
      },
    })
    const points = new Points(geometry, material)
    points.frustumCulled = false
    const scene = new Scene()
    scene.add(points)
    const camera = new OrthographicCamera(0, 1, 0, 1, -1, 1)
    return { renderer, scene, camera, geometry, material }
  } catch {
    return null
  }
}

export function mountPortrait(el: HTMLElement, opts: PortraitOptions = {}): PortraitHandle {
  const base = opts.assetBase ?? `${import.meta.env.BASE_URL}portrait/`
  const reduced = opts.reducedMotion ?? prefersReduced()
  const created: Element[] = []
  const ac = new AbortController()
  const on = <E extends Event>(t: EventTarget, type: string, fn: (e: E) => void) =>
    t.addEventListener(type, fn as EventListener, { signal: ac.signal })

  // ---- DOM -------------------------------------------------------------------------------
  let frame = el.querySelector<HTMLElement>('.portrait-frame, [data-portrait-frame]')
  if (!frame) {
    frame = create('button', 'position:relative;display:block;width:100%;aspect-ratio:341/519;padding:0;' +
      `border:1.5px solid ${INK};background:${PAPER};overflow:hidden;`, created)
    frame.className = 'portrait-frame'
    el.prepend(frame)
  }
  let button: HTMLButtonElement
  const moved: ChildNode[] = []
  if (frame instanceof HTMLButtonElement) {
    button = frame
  } else {
    button = create('button', `${LAYER}pointer-events:auto;display:block;margin:0;padding:0;border:0;` +
      'background:transparent;font:inherit;color:inherit;', created)
    moved.push(...frame.childNodes)
    button.append(...moved)
    frame.append(button)
  }
  button.type = 'button'
  button.setAttribute('aria-pressed', 'false')
  if (!button.hasAttribute('aria-label')) button.setAttribute('aria-label', opts.label ?? DEFAULT_LABEL)
  const fcs = getComputedStyle(frame)
  if (fcs.position === 'static') frame.style.position = 'relative'
  if (fcs.overflow === 'visible') frame.style.overflow = 'hidden'
  button.style.touchAction = 'manipulation'

  const crisp = create('img', `${LAYER}object-fit:cover;opacity:0;`, created)
  crisp.alt = ''
  crisp.decoding = 'async'
  crisp.src = `${base}portrait-infrared.webp`
  const original = create('img', `${LAYER}object-fit:cover;clip-path:circle(0px at 0px 0px);`, created)
  original.alt = ''
  original.decoding = 'async'
  original.src = `${base}portrait-original.jpg`
  const R = LENS.radius
  const ring = create('span', `position:absolute;left:0;top:0;width:${R * 2}px;height:${R * 2}px;box-sizing:border-box;` +
    `border:1.5px solid ${INK};border-radius:50%;box-shadow:0 0 0 3px ${PAPER};pointer-events:none;opacity:0;` +
    'transition:opacity .2s ease;', created)
  const lensTag = create('span', `position:absolute;left:0;top:0;background:${INK};color:${PAPER};padding:3px 7px;` +
    `font-family:${MONO};font-size:10px;letter-spacing:.06em;white-space:nowrap;pointer-events:none;opacity:0;` +
    'transition:opacity .2s ease;', created, 't = 0 · original')
  ring.setAttribute('aria-hidden', 'true')
  lensTag.setAttribute('aria-hidden', 'true')
  const layers: HTMLElement[] = [crisp, original, ring, lensTag]
  button.prepend(...layers)
  if (!button.querySelector('.portrait-tag, [data-portrait-tag]')) {
    const tag = create('span', `position:absolute;left:12px;top:12px;background:${PAPER};border:1.5px solid ${INK};` +
      `padding:4px 8px;font-family:${MONO};font-size:11px;letter-spacing:.06em;color:${INK};pointer-events:none;`,
      created, 'FIG. 0')
    tag.className = 'portrait-tag'
    button.append(tag)
  }

  let caption = el.querySelector('figcaption')
  if (!caption) {
    caption = create('figcaption', `display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;` +
      `font-family:${MONO};font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin-top:12px;`, created)
    el.append(caption)
  }
  let status = caption.querySelector<HTMLElement>('[data-portrait-status]')
  let hint = caption.querySelector<HTMLElement>('[data-portrait-hint]')
  if (!status || !hint) {
    const meta = create('span', 'display:flex;flex-direction:column;gap:4px;', created)
    if (!status) {
      status = create('span', '', created)
      status.setAttribute('data-portrait-status', '')
      meta.append(status)
    }
    if (!hint) {
      hint = create('span', 'color:#6B675F;', created)
      hint.setAttribute('data-portrait-hint', '')
      meta.append(hint)
    }
    caption.prepend(meta)
  }
  status.setAttribute('aria-live', 'polite')
  let replayBtn = caption.querySelector<HTMLButtonElement>('[data-portrait-replay]')
  if (!replayBtn) {
    replayBtn = create('button', `min-height:44px;padding:0 14px;background:transparent;border:1.5px solid ${INK};` +
      `font-family:${MONO};font-size:11px;text-transform:uppercase;letter-spacing:.06em;cursor:pointer;color:${INK};`,
      created, '↻ Re-run denoise')
    replayBtn.type = 'button'
    replayBtn.setAttribute('data-portrait-replay', '')
    caption.append(replayBtn)
  }

  // ---- Animation -------------------------------------------------------------------------
  const timeline = new Timeline()
  let grid: DotGrid | null = null
  let gl: GL | null = null
  let disposed = false
  let visible = typeof IntersectionObserver === 'undefined'
  let raf = 0
  let manual = false
  let autoplayed = false
  let lastStatus = ''
  let quietUser = false
  let quietNow = false
  let announceTimer = 0
  function updateLive(): void {
    const quiet = quietUser || timeline.isPlaying
    if (quiet === quietNow) return
    quietNow = quiet
    clearTimeout(announceTimer)
    status!.setAttribute('aria-live', quiet ? 'off' : 'polite')
    if (!quiet) {
      // Re-insert the text so the live region announces the settled state once.
      status!.textContent = ''
      announceTimer = window.setTimeout(() => {
        if (!disposed) status!.textContent = lastStatus
      }, 60)
    }
  }
  let fallen = false
  let mode: PortraitMode = 'loading'
  const listeners = new Set<ProgressListener>()
  const state = (): PortraitState => ({ playing: timeline.isPlaying, mode })
  function emit(): void {
    if (!listeners.size) return
    const s = state()
    for (const cb of listeners) cb(timeline.progress, s)
  }

  const now = () => performance.now()

  // Card tilt: eased value and target. The whole frame tilts in CSS; the crisp image is never faded.
  let tilt: Tilt = FLAT
  let tiltTarget: Tilt = FLAT
  let tiltRaf = 0
  let tiltLast = 0
  const tiltOn = tiltEnabled(reduced, true)

  function render(): void {
    if (!gl) return
    const u = gl.material.uniforms
    u.uTime.value = timeline.progress * TOTAL
    // Depth relief only shows while the dots do (fly-in, scrubbing): a turn that dies out at p = 1.
    u.uRot.value.set(0, flySwing(timeline.progress, tiltOn))
    gl.renderer.render(gl.scene, gl.camera)
  }

  function apply(): void {
    const p = timeline.progress
    crisp.style.opacity = String(crispOpacity(p))
    if (gl) {
      const show = p < 1
      gl.renderer.domElement.style.visibility = show ? 'visible' : 'hidden'
      if (show) render()
    }
    const s = statusText(grid ? grid.count : null, progressToT(p))
    if (s !== lastStatus) status!.textContent = lastStatus = s
    updateLive()
    emit()
  }

  function tiltFrame(t: number): void {
    tiltRaf = 0
    if (disposed) return
    tilt = easeTilt(tilt, tiltTarget, t - tiltLast)
    tiltLast = t
    const settled = tiltSettled(tilt, tiltTarget)
    if (settled) tilt = tiltTarget
    applyCard()
    if (!settled) tiltRaf = requestAnimationFrame(tiltFrame)
  }

  function applyCard(): void {
    const flat = tilt.x === 0 && tilt.y === 0
    frame!.style.transform = flat ? '' : cardTransform(tilt)
    frame!.style.boxShadow = flat ? '' : cardShadow(tilt)
    frame!.style.willChange = flat ? '' : 'transform'
  }

  function setTiltTarget(t: Tilt): void {
    tiltTarget = t
    if (!tiltOn || tiltRaf || disposed) return
    tiltLast = now()
    tiltRaf = requestAnimationFrame(tiltFrame)
  }

  function loop(): void {
    raf = 0
    if (disposed) return
    if (timeline.tick(now())) apply()
    if (timeline.isPlaying && visible) raf = requestAnimationFrame(loop)
  }

  function ensureLoop(): void {
    if (!raf && !disposed && timeline.isPlaying && visible) raf = requestAnimationFrame(loop)
  }

  function maybeAutoplay(): void {
    if (opts.autoplay === false || manual || autoplayed || !visible || !gl) return
    autoplayed = true
    timeline.play(now())
    ensureLoop()
  }

  function fallback(): void {
    // Reduced motion, no WebGL, or no data: the crisp halftone, immediately.
    fallen = true
    mode = 'static'
    hideReplay()
    timeline.set(1)
    apply()
  }

  function hideReplay(): void {
    // Nothing to re-run once we show the static halftone (or the visitor asked for no motion).
    if (replayBtn) {
      replayBtn.hidden = true
      replayBtn.style.display = 'none'
    }
  }

  function resize(): void {
    if (!gl) return
    const w = button.clientWidth
    const h = button.clientHeight
    if (!w || !h) return
    const pr = Math.min(window.devicePixelRatio || 1, 2)
    gl.renderer.setPixelRatio(pr)
    gl.renderer.setSize(w, h, false)
    gl.material.uniforms.uWidthPx.value = w * pr
    if (timeline.progress < 1) render()
  }

  const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting
    maybeAutoplay()
    ensureLoop()
  }, { threshold: 0.2 })
  io?.observe(button)
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    resize()
    updateLens()
  })
  ro?.observe(button)

  function start(file: DotsFile): void {
    if (disposed) return
    grid = parseDots(file)
    if (!(gl = createGL(grid, opts.seed ?? 7))) return fallback()
    mode = 'live'
    if (reduced) {
      // No autoplay: start on the finished halftone. The dots stay available for scrubbing,
      // which is user-driven motion.
      autoplayed = true
      hideReplay()
      if (!manual) timeline.set(1)
    }
    const canvas = gl.renderer.domElement
    canvas.style.cssText = LAYER
    canvas.setAttribute('aria-hidden', 'true')
    crisp.after(canvas)
    on(canvas, 'webglcontextlost', () => {
      cancelAnimationFrame(raf)
      raf = 0
      disposeGL()
      fallback()
    })
    resize()
    apply()
    maybeAutoplay()
  }

  function disposeGL(): void {
    if (!gl) return
    gl.geometry.dispose()
    gl.material.dispose()
    gl.renderer.dispose()
    gl.renderer.domElement.remove()
    gl = null
  }

  apply()
  if (opts.dots) start(opts.dots)
  else {
    fetch(`${base}portrait-dots.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`portrait: ${r.status}`))))
      .then((f: DotsFile) => start(f))
      .catch(() => {
        if (!disposed) fallback()
      })
  }

  // ---- Lens ------------------------------------------------------------------------------
  const lens: LensState = { hover: false, pinned: false, x: 0, y: 0 }

  function updateLens(): void {
    const w = button.offsetWidth
    const h = button.offsetHeight
    const v = lensView(lens, w, h, reduced)
    original.style.transition = v.transition
    original.style.clipPath = v.clipPath
    ring.style.opacity = lensTag.style.opacity = v.ringVisible ? '1' : '0'
    ring.style.transform = `translate(${(lens.x - R).toFixed(1)}px, ${(lens.y - R).toFixed(1)}px)`
    lensTag.style.transform =
      `translate(${lens.x.toFixed(1)}px, ${(lens.y + R + LENS.tagGap).toFixed(1)}px) translateX(-50%)`
    button.style.cursor = v.cursor
    button.setAttribute('aria-pressed', v.pressed)
    if (hint!.textContent !== v.hint) hint!.textContent = v.hint
  }

  // ---- Card tilt ---------------------------------------------------------------------------
  // Pointer over the portrait frame tilts the whole card (CSS perspective); leaving eases it flat.
  // Lens hit-testing stays correct under the tilt because the lens uses offsetX/Y, which the
  // browser reports in the element's own (untransformed) coordinates. Phones use deviceorientation
  // where it fires without a permission prompt (iOS's prompt is skipped).
  if (!reduced) {
    on<PointerEvent>(frame, 'pointermove', (e) => {
      if (e.pointerType === 'touch') return
      const w = button.offsetWidth
      const h = button.offsetHeight
      if (!w || !h) return
      const p = pointerInButton(e)
      setTiltTarget(tiltFromPointer(p.x / w, p.y / h))
    })
    on(frame, 'pointerleave', () => setTiltTarget(FLAT))
    const needsPermission =
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof (DeviceOrientationEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function'
    const hoverDevice = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!needsPermission && !hoverDevice) {
      on<DeviceOrientationEvent>(window, 'deviceorientation', (e) => {
        if (e.beta == null || e.gamma == null) return // desktop Chrome fires one empty event
        setTiltTarget(tiltFromOrientation(e.beta, e.gamma))
      })
    }
  }

  // Pointer in the button's layout px, correct even while the frame is tilted: offsetX/Y are
  // reported in the target's own coordinate space. Fall back to the rect maths otherwise.
  function pointerInButton(e: MouseEvent): { x: number; y: number } {
    if (e.target === button && Number.isFinite(e.offsetX)) return { x: e.offsetX, y: e.offsetY }
    return toLocal(e)
  }
  const toLocal = (e: MouseEvent) => {
    // Layers are positioned inside the border, so measure from the padding box.
    const p = localPoint(e.clientX, e.clientY, button.getBoundingClientRect(), button.offsetWidth)
    return { x: p.x - button.clientLeft, y: p.y - button.clientTop }
  }

  on<PointerEvent>(button, 'pointermove', (e) => {
    if (e.pointerType === 'touch') return // no hover on touch: a tap pins instead
    Object.assign(lens, pointerInButton(e), { hover: true })
    updateLens()
  })
  on<PointerEvent>(button, 'pointerleave', (e) => {
    if (e.pointerType === 'touch') return
    lens.hover = false
    updateLens()
  })
  on<MouseEvent>(button, 'click', (e) => {
    lens.pinned = !lens.pinned
    if (lens.pinned) {
      // detail 0 = keyboard activation: no pointer coordinates.
      Object.assign(lens, e.detail === 0 ? defaultCentre(button.offsetWidth, button.offsetHeight) : pointerInButton(e))
    }
    updateLens()
  })
  on(button, 'focus', () => {
    let keyboard = false
    try {
      keyboard = button.matches(':focus-visible')
    } catch {
      keyboard = false
    }
    if (!keyboard) return
    // Show the lens centred as a preview; aria-pressed stays false until Enter/Space pins it.
    Object.assign(lens, defaultCentre(button.offsetWidth, button.offsetHeight), { hover: true })
    updateLens()
  })
  on(button, 'blur', () => {
    lens.pinned = false
    lens.hover = false
    updateLens()
  })
  updateLens()

  function replay(): void {
    if (disposed || !gl) return
    manual = false
    autoplayed = true
    timeline.replay(now())
    apply()
    ensureLoop()
  }
  on(replayBtn, 'click', replay)

  return {
    replay,
    progress: () => timeline.progress,
    quietStatus(quiet: boolean) {
      if (disposed) return
      quietUser = quiet
      updateLive()
    },
    onProgress(cb: ProgressListener) {
      listeners.add(cb)
      cb(timeline.progress, state())
      return () => {
        listeners.delete(cb)
      }
    },
    setProgress(p: number) {
      // Works before the dots have loaded too; ignored once we've fallen back to the image.
      if (disposed || fallen) return
      manual = true
      cancelAnimationFrame(raf)
      raf = 0
      timeline.set(p)
      apply()
    },
    dispose() {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(raf)
      cancelAnimationFrame(tiltRaf)
      clearTimeout(announceTimer)
      listeners.clear()
      ac.abort()
      io?.disconnect()
      ro?.disconnect()
      disposeGL()
      if (moved.length) frame!.append(...moved)
      for (const n of created) n.remove()
      button.style.cursor = ''
    },
  }
}
