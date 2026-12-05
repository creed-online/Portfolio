import './figure.css'
import { projectUrl, urlHost } from '../data/links'
import type { EmbeddedData, EmbeddedProject } from '../data/projects'
import { launchHint, launchTarget, parseLaunch } from '../latent/launch'
import { clusterCentroids } from '../latent/clusters'
import { pickNearest, type ScreenPoint } from '../latent/pick'
import { EditorialPanel, type PanelContent } from '../ui/panel'
import { paperHref } from '../ui/work'
import { prefersReducedMotion } from '../utils/motion'
import { GLView, webgl2 } from './gl'
import { showingText } from './announce'
import { allocLabels, layoutLabels, MODE_CLUSTER, type Rect } from './labels'
import { nearestNeighbours } from './neighbours'
import { damp, dragRotation, rotationToward, swayYaw, type Rotation } from './rotation'
import { allocStyles, EMPTY_SEARCH, labelOrder, pointStyles, searchState, type SearchState } from './styles'
import { SVGView } from './svg'
import type { FigureView } from './view'

export interface FigureOptions {
  /** Override prefers-reduced-motion (default: read from the OS). */
  reducedMotion?: boolean
  /** Skip WebGL and draw the static SVG scatter. */
  forceFallback?: boolean
}

export interface FigureHandle {
  dispose(): void
  /** Run a keyword search (as if typed); returns matching ids, best first. */
  search(q: string): string[]
  /** Highlight an item, anchor the hover card on it and turn the figure towards it. */
  focusItem(id: string): void
  /** Focus the search input (the page-wide `/` and Ctrl/Cmd+K shortcut lives in main.ts). */
  focusSearch(): void
}

const PICK_RADIUS_PX = 14
const TOUCH_PICK_RADIUS_PX = 24
const CLICK_SLOP_PX = 5
const ROTATE_LAMBDA = 9
const SWAY_LAMBDA = 1.5
const IDLE_AFTER_MS = 1800
/** Grace period for the pointer to travel from a dot to its card before the card hides. */
const CARD_GRACE_MS = 220

/** 'tap': a first touch on a project dot; the card shows Open / Details, a second tap opens. */
type HoverSource = 'pointer' | 'focus' | 'api' | 'tap'

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag)
  n.className = className
  if (text !== undefined) n.textContent = text
  return n
}

/** Opens a project in a new tab. Call it synchronously inside the click or key gesture. */
function openUrl(url: string): void {
  window.open(url, '_blank', 'noopener')
}

/**
 * Fig. 1: paper-and-ink latent-space scatter. Builds everything inside `el` (an empty
 * div#figure-1, ~560px tall): canvas or SVG, an HTML overlay for labels and axes, the
 * search row, a hover card, an aria-live status and a visually hidden button list.
 * Never throws for missing WebGL; falls back to a static SVG scatter.
 */
export function mountFigure(el: HTMLElement, data: EmbeddedData, opts: FigureOptions = {}): FigureHandle {
  const items: readonly EmbeddedProject[] = data.items
  const n = items.length
  const reduced = opts.reducedMotion ?? prefersReducedMotion()
  const clusterName = new Map(data.clusters.map((c) => [c.id, c.name]))
  const centroids = clusterCentroids(items)
  const clusterIds = data.clusters.map((c) => c.id).filter((id) => centroids.has(id))
  const clusterAnchors = clusterIds.map((id) => centroids.get(id)!)
  const meta = (it: EmbeddedProject) => `${clusterName.get(it.cluster) ?? 'cluster'} · ${it.kind} · ${it.year}`

  // ---------- DOM ----------
  el.classList.add('fig1-host')
  const root = h('div', 'fig1')
  const plot = h('div', 'fig1__plot')
  const canvasLayer = h('div', 'fig1__layer')
  const labelLayer = h('div', 'fig1__labels')
  labelLayer.setAttribute('aria-hidden', 'true')
  const axisX = h('span', 'fig1__axis fig1__axis--x', 'UMAP-1 →')
  const axisY = h('span', 'fig1__axis fig1__axis--y', 'UMAP-2 →')
  axisX.setAttribute('aria-hidden', 'true')
  axisY.setAttribute('aria-hidden', 'true')

  const searchRow = h('div', 'fig1__search')
  const searchId = `${el.id || 'fig1'}-search`
  const searchLabel = h('label', 'fig1__sr', 'Search the figure')
  searchLabel.htmlFor = searchId
  const prompt = h('span', 'fig1__prompt', '>')
  prompt.setAttribute('aria-hidden', 'true')
  const input = h('input', 'fig1__input')
  input.id = searchId
  input.type = 'search'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.placeholder = `search ${n} vectors…`
  input.setAttribute('aria-describedby', `${searchId}-status`)
  input.setAttribute('aria-keyshortcuts', '/ Control+K Meta+K')
  const hint = h('p', 'fig1__hint')
  hint.setAttribute('aria-hidden', 'true') // the status line announces the same thing
  searchRow.append(searchLabel, prompt, input, hint)

  const card = h('div', 'fig1__card')
  card.setAttribute('aria-hidden', 'true')
  const cardMeta = h('p', 'fig1__card-meta')
  const cardTitle = h('p', 'fig1__card-title')
  const cardSummary = h('p', 'fig1__card-summary')
  const cardLaunch = h('p', 'fig1__card-launch')
  const cardInfo = h('button', 'fig1__card-info', 'i')
  cardInfo.type = 'button'
  cardInfo.tabIndex = -1 // pointer helper; the keyboard list has a Details button per project
  cardInfo.setAttribute('aria-label', 'Details')
  cardInfo.title = 'Details'
  const cardPaper = h('a', 'fig1__card-paper', 'paper →')
  cardPaper.tabIndex = -1 // pointer helper; the work index and the panel link the paper too
  const cardActions = h('div', 'fig1__card-actions')
  const cardOpen = h('a', 'fig1__card-open', 'Open ↗')
  cardOpen.target = '_blank'
  cardOpen.rel = 'noopener'
  cardOpen.tabIndex = -1
  const cardDetails = h('button', 'fig1__card-details', 'Details')
  cardDetails.type = 'button'
  cardDetails.tabIndex = -1
  cardActions.append(cardOpen, cardDetails)
  card.append(cardInfo, cardPaper, cardMeta, cardTitle, cardSummary, cardLaunch, cardActions)

  const status = h('p', 'fig1__sr')
  status.id = `${searchId}-status`
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')

  const list = h('nav', 'fig1__list fig1__sr-focusable')
  list.setAttribute('aria-label', 'Fig. 1 items by cluster')
  const buttons: HTMLButtonElement[] = []
  for (const id of data.clusters.map((c) => c.id)) {
    const members = items.map((it, i) => [it, i] as const).filter(([it]) => it.cluster === id)
    if (members.length === 0) continue
    const group = h('section', 'fig1__list-group')
    group.append(h('h3', 'fig1__list-cluster', clusterName.get(id) ?? ''))
    const ul = h('ul', 'fig1__list-items')
    for (const [it, i] of members) {
      const li = h('li', '')
      const url = it.kind === 'project' ? projectUrl(it) : null
      if (url) {
        // Projects: the link opens it (Enter or click), Details opens the panel.
        const a = h('a', 'fig1__list-link', `Open ${it.title} ↗`)
        a.href = url
        a.target = '_blank'
        a.rel = 'noopener'
        a.dataset.index = String(i)
        li.append(a, ' ')
      }
      const b = h('button', 'fig1__list-button', url ? 'Details' : `${it.title} (${it.kind})`)
      b.type = 'button'
      b.setAttribute('aria-haspopup', 'dialog')
      if (url) b.setAttribute('aria-label', `${it.title} details`)
      b.dataset.index = String(i)
      buttons[i] = b
      li.append(b)
      ul.append(li)
    }
    group.append(ul)
    list.append(group)
  }

  const labels: HTMLSpanElement[] = items.map((it) => {
    const s = h('span', `fig1__label fig1__label--${it.kind}`, it.title)
    labelLayer.append(s)
    return s
  })
  const clusterLabels: HTMLSpanElement[] = clusterIds.map((id) => {
    const s = h('span', 'fig1__cluster', clusterName.get(id) ?? '')
    labelLayer.append(s)
    return s
  })

  plot.append(canvasLayer, labelLayer, card, searchRow, axisX, axisY)
  root.append(plot, status, list)
  el.replaceChildren(root)

  // ---------- state ----------
  let search: SearchState = EMPTY_SEARCH
  let hovered = -1
  let hoverSource: HoverSource = 'pointer'
  const styles = allocStyles(n)
  let order: number[] = []
  const cur: Rotation = { yaw: 0, pitch: 0 }
  const target: Rotation = { yaw: 0, pitch: 0 }
  const shown: Rotation = { yaw: 0, pitch: 0 }
  let swayWeight = 0
  let swayT = 0
  let lastInteraction = -Infinity
  let visibleRatio = 0
  let pageVisible = document.visibilityState !== 'hidden'
  let width = 1
  let height = 1
  let raf = 0
  let lastNow = 0
  let dirty = true
  let disposed = false
  let reserved: Rect | null = null

  const screen: ScreenPoint[] = items.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
  const clusterScreen: ScreenPoint[] = clusterIds.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
  const L = allocLabels(n + clusterIds.length)
  for (let k = 0; k < clusterIds.length; k++) L.mode[n + k] = MODE_CLUSTER
  const lastX = new Float32Array(L.n).fill(NaN)
  const lastY = new Float32Array(L.n).fill(NaN)
  const lastVis = new Uint8Array(L.n).fill(2)
  const labelEls: HTMLElement[] = [...labels, ...clusterLabels]

  // ---------- view ----------
  let view: FigureView = createView()

  function createView(forceSvg = false): FigureView {
    if (!opts.forceFallback && !forceSvg) {
      const canvas = h('canvas', 'fig1__canvas')
      canvas.setAttribute('aria-hidden', 'true')
      const ctx = webgl2(canvas)
      if (ctx) {
        try {
          const v = new GLView(canvas, ctx, items, clusterAnchors)
          canvasLayer.append(canvas)
          canvas.addEventListener('webglcontextlost', onContextLost)
          root.classList.add('is-webgl')
          return v
        } catch {
          // fall through to SVG
        }
      }
    }
    root.classList.remove('is-webgl')
    root.classList.add('is-static')
    return new SVGView(canvasLayer, items, clusterAnchors)
  }

  function onContextLost(e: Event): void {
    e.preventDefault()
    if (view.kind !== 'webgl') return
    // Swap to the static scatter rather than leave a blank figure.
    view.dispose()
    canvasLayer.replaceChildren()
    view = createView(true)
    view.resize(width, height)
    view.setStyles(styles)
    markDirty()
  }

  // ---------- styles / labels ----------
  function applyState(): void {
    pointStyles(items, search, hovered, styles)
    view.setStyles(styles)
    order = labelOrder(items, search, hovered)
    for (let k = 0; k < clusterIds.length; k++) order.push(n + k)
    items.forEach((it, i) => {
      const lab = labels[i]
      lab.classList.toggle('is-hot', search.best === it.id)
      lab.classList.toggle('is-hover', i === hovered)
      lab.classList.toggle('is-dim', styles.alpha[i] < 1)
      L.forced[i] = search.best === it.id || i === hovered ? 1 : 0
      L.r[i] = styles.size[i] / 2
    })
    measureLabels()
    updateCard()
    markDirty()
  }

  function measureLabels(): void {
    for (let i = 0; i < L.n; i++) {
      L.w[i] = labelEls[i].offsetWidth
      L.h[i] = labelEls[i].offsetHeight
    }
  }

  const urlOf = (it: EmbeddedProject) => (it.kind === 'project' ? projectUrl(it) : null)

  function updateCard(): void {
    const it = hovered >= 0 ? items[hovered] : null
    if (!it || panel.isOpen) {
      card.classList.remove('is-shown')
      return
    }
    cardMeta.textContent = meta(it)
    cardTitle.textContent = it.title
    cardSummary.textContent = it.summary
    const url = urlOf(it)
    const tap = hoverSource === 'tap'
    card.classList.toggle('has-link', url !== null)
    card.classList.toggle('is-tap', tap && url !== null)
    cardLaunch.textContent = url ? `click → ${urlHost(url)} ↗` : ''
    if (url) cardOpen.href = url
    else cardOpen.removeAttribute('href')
    const paper = it.kind === 'project' ? paperHref(it.id) : null
    card.classList.toggle('has-paper', paper !== null)
    if (paper) cardPaper.href = paper
    else cardPaper.removeAttribute('href')
    card.classList.add('is-shown')
  }

  function placeLabels(): void {
    for (let i = 0; i < n; i++) {
      const p = screen[i]
      const ok = p.depth >= -1 && p.depth <= 1
      L.x[i] = ok ? p.x : NaN
      L.y[i] = ok ? p.y : NaN
    }
    for (let k = 0; k < clusterIds.length; k++) {
      const p = clusterScreen[k]
      const ok = p.depth >= -1 && p.depth <= 1
      L.x[n + k] = ok ? p.x : NaN
      L.y[n + k] = ok ? p.y : NaN
    }
    layoutLabels(L, order, width, height, reserved)
    for (let i = 0; i < L.n; i++) {
      const vis = L.visible[i]
      const elx = labelEls[i]
      if (vis !== lastVis[i]) {
        elx.style.visibility = vis ? 'visible' : 'hidden'
        lastVis[i] = vis
      }
      if (!vis) continue
      const x = L.left[i]
      const y = L.top[i]
      if (Math.abs(x - lastX[i]) > 0.1 || Math.abs(y - lastY[i]) > 0.1 || lastX[i] !== lastX[i]) {
        elx.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
        lastX[i] = x
        lastY[i] = y
      }
    }
    if (hovered >= 0 && card.classList.contains('is-shown')) {
      const p = screen[hovered]
      const cw = card.offsetWidth
      const ch = card.offsetHeight
      const off = 18
      let x = p.x + off
      let y = p.y + off
      if (x + cw > width) x = p.x - off - cw
      if (y + ch > height) y = p.y - off - ch
      card.style.transform = `translate(${Math.max(0, x).toFixed(1)}px, ${Math.max(0, y).toFixed(1)}px)`
    }
  }

  // ---------- loop ----------
  const running = () => visibleRatio > 0 && pageVisible && !disposed

  function markDirty(): void {
    dirty = true
    wake()
  }

  function wake(): void {
    if (!raf && running()) {
      lastNow = performance.now()
      raf = requestAnimationFrame(tick)
    }
  }

  function tick(now: number): void {
    raf = 0
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000))
    lastNow = now
    const interacting = drag !== null || (hovered >= 0 && hoverSource === 'pointer')
    const idle = !reduced && view.kind === 'webgl' && !interacting && now - lastInteraction > IDLE_AFTER_MS
    if (reduced) {
      cur.yaw = target.yaw
      cur.pitch = target.pitch
      swayWeight = 0
    } else {
      cur.yaw = damp(cur.yaw, target.yaw, ROTATE_LAMBDA, dt)
      cur.pitch = damp(cur.pitch, target.pitch, ROTATE_LAMBDA, dt)
      swayWeight = damp(swayWeight, idle ? 1 : 0, SWAY_LAMBDA, dt)
      if (swayWeight > 1e-3) swayT += dt
    }
    shown.yaw = cur.yaw + swayYaw(swayT, swayWeight)
    shown.pitch = cur.pitch
    view.frame(shown, screen, clusterScreen)
    placeLabels()
    dirty = false
    const moving = Math.abs(cur.yaw - target.yaw) > 1e-4 || Math.abs(cur.pitch - target.pitch) > 1e-4
    const swaying = idle || swayWeight > 1e-3
    if ((moving || swaying || dirty) && view.kind === 'webgl') wake()
    else if (!reduced && view.kind === 'webgl' && !interacting) {
      // Settled: check back when the sway should start.
      window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(wake, IDLE_AFTER_MS)
    }
  }
  let idleTimer = 0

  function touch(): void {
    lastInteraction = performance.now()
  }

  // ---------- hover / select ----------
  function setHover(i: number, source: HoverSource): void {
    if (i === hovered && source === hoverSource) return
    hovered = i
    hoverSource = source
    root.classList.toggle('is-pointing', i >= 0 && source === 'pointer')
    applyState()
  }

  function frameTo(i: number): void {
    if (view.kind !== 'webgl') return
    rotationToward(view.local(i), target)
    if (reduced) {
      cur.yaw = target.yaw
      cur.pitch = target.pitch
    }
    touch()
    markDirty()
  }

  function panelContent(i: number): PanelContent {
    const it = items[i]
    const byId = new Map(items.map((x) => [x.id, x]))
    return {
      item: it,
      meta: meta(it),
      neighbours: nearestNeighbours(items, it.id, 3).map((nb) => ({ id: nb.id, title: byId.get(nb.id)?.title ?? nb.id, score: nb.score })),
    }
  }

  function openPanel(i: number): void {
    panel.open(panelContent(i), buttons[i] ?? null)
    updateCard()
  }

  const indexOf = (id: string) => items.findIndex((it) => it.id === id)

  const panel = new EditorialPanel({
    onNeighbour: (id) => {
      const i = indexOf(id)
      if (i < 0) return
      focusItem(id)
      openPanel(i)
    },
    onClose: () => updateCard(),
  })

  // ---------- search ----------
  function runSearch(q: string): string[] {
    search = searchState(parseLaunch(q).query, items)
    const launch = launchTarget(search, items)
    const hintText = launchHint(launch)
    if (hintText) {
      const key = h('span', 'fig1__hint-key', '↵')
      hint.replaceChildren(key, ` ${hintText}`)
    } else {
      hint.replaceChildren()
    }
    if (!search.query) {
      status.textContent = ''
    } else if (search.ranked.length === 0) {
      status.textContent = `No matches for “${search.query}”.`
    } else {
      const best = items[indexOf(search.best!)]
      const k = search.ranked.length
      const action = launch?.kind === 'open' ? `open ${urlHost(launch.url)} in a new tab` : 'turn to it'
      status.textContent = `${k} ${k === 1 ? 'match' : 'matches'} for “${search.query}”. Best: ${best.title}. Press Enter to ${action}.`
    }
    root.classList.toggle('is-searching', search.matches !== null)
    applyState()
    return [...search.ranked]
  }

  function onInput(): void {
    runSearch(input.value)
  }

  function onSearchKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      const launch = launchTarget(search, items)
      if (launch?.kind === 'open') {
        openUrl(launch.url)
        status.textContent = `Opening ${urlHost(launch.url)} in a new tab.`
      } else if (launch?.kind === 'focus') {
        frameTo(indexOf(launch.id))
      }
    } else if (e.key === 'Escape') {
      if (input.value || search.query) {
        e.preventDefault()
        input.value = ''
        runSearch('')
        target.yaw = 0
        target.pitch = 0
        markDirty()
      } else {
        input.blur()
      }
    }
  }

  // ---------- pointer ----------
  let graceTimer = 0
  /** Touch: the project dot tapped once (its card is showing); a second tap opens it. */
  let armed = -1

  function cancelGrace(): void {
    window.clearTimeout(graceTimer)
    graceTimer = 0
  }

  /** Hide the pointer card after a short grace, so the pointer can reach the card's `i` button. */
  function hidePointerCardSoon(): void {
    if (graceTimer) return
    graceTimer = window.setTimeout(() => {
      graceTimer = 0
      if (hoverSource === 'pointer' && hovered >= 0) setHover(-1, 'pointer')
    }, CARD_GRACE_MS)
  }

  let drag: { id: number; x: number; y: number; start: Rotation; moved: boolean } | null = null

  function localPoint(e: PointerEvent): { x: number; y: number } {
    const r = plot.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function pickAt(x: number, y: number, pointerType = 'mouse'): number {
    return pickNearest(screen, x, y, pointerType === 'touch' ? TOUCH_PICK_RADIUS_PX : PICK_RADIUS_PX)
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || searchRow.contains(e.target as Node) || card.contains(e.target as Node)) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: { yaw: target.yaw, pitch: target.pitch }, moved: false }
    touch()
  }

  function onPointerMove(e: PointerEvent): void {
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) > CLICK_SLOP_PX && view.kind === 'webgl') {
        drag.moved = true
        plot.setPointerCapture?.(e.pointerId)
        root.classList.add('is-dragging')
        if (hoverSource === 'pointer') setHover(-1, 'pointer')
      }
      if (drag.moved) {
        dragRotation(drag.start, dx, dy, target)
        touch()
        markDirty()
        return
      }
    }
    if (e.pointerType === 'touch' && !drag) return
    if (card.contains(e.target as Node)) {
      // Over the card: keep its hover alive so the `i` button can be pressed.
      cancelGrace()
      return
    }
    const p = localPoint(e)
    const i = pickAt(p.x, p.y)
    if (i >= 0) {
      cancelGrace()
      touch()
      setHover(i, 'pointer')
    } else if (hoverSource === 'pointer' && hovered >= 0) {
      hidePointerCardSoon()
    }
  }

  function onPointerUp(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return
    const wasDrag = drag.moved
    drag = null
    root.classList.remove('is-dragging')
    if (plot.hasPointerCapture?.(e.pointerId)) plot.releasePointerCapture(e.pointerId)
    touch()
    if (wasDrag) return
    const p = localPoint(e)
    const i = pickAt(p.x, p.y, e.pointerType)
    if (i < 0) {
      if (armed >= 0 || hoverSource === 'tap') {
        armed = -1
        setHover(-1, 'pointer')
      }
      return
    }
    const url = urlOf(items[i])
    if (!url) {
      armed = -1
      openPanel(i)
    } else if (e.pointerType === 'touch' && armed !== i) {
      armed = i
      setHover(i, 'tap')
    } else {
      armed = -1
      openUrl(url)
    }
  }

  function onPointerCancel(): void {
    drag = null
    root.classList.remove('is-dragging')
  }

  function onPointerLeave(): void {
    cancelGrace()
    if (!drag && hoverSource === 'pointer' && hovered >= 0) setHover(-1, 'pointer')
  }

  // ---------- card buttons ----------
  function onCardClick(e: MouseEvent): void {
    const t = e.target as Element
    if (hovered < 0) return
    if (t.closest('.fig1__card-info, .fig1__card-details')) {
      armed = -1
      openPanel(hovered)
    } else if (t.closest('.fig1__card-open')) {
      armed = -1 // the link opens the project itself
    }
  }

  // ---------- keyboard list ----------
  function onListFocus(e: FocusEvent): void {
    const i = Number((e.target as HTMLElement).dataset.index)
    if (Number.isInteger(i)) setHover(i, 'focus')
  }
  function onListBlur(): void {
    if (hoverSource === 'focus') setHover(-1, 'focus')
  }
  function onListClick(e: MouseEvent): void {
    // Project links open by themselves; only the buttons need handling.
    const b = (e.target as Element).closest<HTMLButtonElement>('.fig1__list-button')
    const i = Number(b?.dataset.index)
    if (b && Number.isInteger(i)) openPanel(i)
  }

  // ---------- observers ----------
  function measure(): void {
    width = plot.clientWidth || 1
    height = plot.clientHeight || 1
    view.resize(width, height)
    const r = searchRow.getBoundingClientRect()
    const pr = plot.getBoundingClientRect()
    reserved = { x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height }
    markDirty()
  }
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
  ro?.observe(plot)
  // Without IntersectionObserver the figure counts as always visible.
  const io =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(
          (entries) => {
            for (const en of entries) visibleRatio = en.isIntersecting ? en.intersectionRatio || 0.01 : 0
            if (running()) wake()
          },
          { threshold: [0, 0.25, 0.5] },
        )
  if (!io) visibleRatio = 1
  io?.observe(plot)
  function onVisibility(): void {
    pageVisible = document.visibilityState !== 'hidden'
    wake()
  }

  input.addEventListener('input', onInput)
  input.addEventListener('keydown', onSearchKey)
  document.addEventListener('visibilitychange', onVisibility)
  card.addEventListener('click', onCardClick)
  plot.addEventListener('pointerdown', onPointerDown)
  plot.addEventListener('pointermove', onPointerMove)
  plot.addEventListener('pointerup', onPointerUp)
  plot.addEventListener('pointercancel', onPointerCancel)
  plot.addEventListener('pointerleave', onPointerLeave)
  list.addEventListener('focusin', onListFocus)
  list.addEventListener('focusout', onListBlur)
  list.addEventListener('click', onListClick)
  const fontsReady = document.fonts?.ready
  fontsReady?.then(() => {
    if (!disposed) {
      measureLabels()
      markDirty()
    }
  })

  measure()
  applyState()

  function focusItem(id: string): void {
    const i = indexOf(id)
    if (i < 0) return
    setHover(i, 'api')
    frameTo(i)
    status.textContent = showingText(items[i].title)
  }

  return {
    search(q: string): string[] {
      input.value = q
      return runSearch(q)
    },
    focusItem,
    focusSearch(): void {
      input.focus({ preventScroll: true })
      input.select()
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(raf)
      raf = 0
      window.clearTimeout(idleTimer)
      ro?.disconnect()
      io?.disconnect()
      input.removeEventListener('input', onInput)
      input.removeEventListener('keydown', onSearchKey)
      document.removeEventListener('visibilitychange', onVisibility)
      card.removeEventListener('click', onCardClick)
      window.clearTimeout(graceTimer)
      plot.removeEventListener('pointerdown', onPointerDown)
      plot.removeEventListener('pointermove', onPointerMove)
      plot.removeEventListener('pointerup', onPointerUp)
      plot.removeEventListener('pointercancel', onPointerCancel)
      plot.removeEventListener('pointerleave', onPointerLeave)
      list.removeEventListener('focusin', onListFocus)
      list.removeEventListener('focusout', onListBlur)
      list.removeEventListener('click', onListClick)
      canvasLayer.querySelector('canvas')?.removeEventListener('webglcontextlost', onContextLost)
      view.dispose()
      panel.dispose()
      el.replaceChildren()
      el.classList.remove('fig1-host')
    },
  }
}

