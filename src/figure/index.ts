import './figure.css'
import { projectUrl, urlHost } from '../data/links'
import type { EmbeddedData, EmbeddedProject } from '../data/projects'
import { launchHint, launchTarget, parseLaunch, PLAY_TARGET } from '../latent/launch'
import type { NNController } from '../games/nn/game'
import { clusterCentroids } from '../latent/clusters'
import { pickNearest, type ScreenPoint } from '../latent/pick'
import { EditorialPanel, type PanelContent } from '../ui/panel'
import { paperHref } from '../ui/work'
import { prefersReducedMotion } from '../utils/motion'
import { GLView, webgl2 } from './gl'
import { showingText } from './announce'
import { allocSegment, connector, nearestCorner, type Segment } from './connector'
import { markNudgeSeen, nudgeSeen, shouldNudge, type NudgeEvent } from './nudge'
import { allocLabels, layoutLabels, MODE_CLUSTER, type Rect } from './labels'
import { nearestNeighbours } from './neighbours'
import {
  depthOrder,
  flattenPose,
  FLATTEN_S,
  inertiaStep,
  LABEL_MIN_FADE,
  MAX_PITCH_3D,
  nearestTurn,
  orbitDrag,
  orbitToward,
  POSE_3D,
  releaseVelocity,
  trackVelocity,
  type Pose,
} from './orbit'
import { damp, DRAG_RAD_PER_PX, dragRotation, rotationToward, swayYaw, type Rotation } from './rotation'
import {
  allocStyles,
  EMPTY_SEARCH,
  gameLabelOrder,
  gameStyles,
  labelOrder,
  pointStyles,
  searchState,
  type GameLook,
  type SearchState,
} from './styles'
import { spreadFactors, spreadPosition } from './fit'
import { SVGView } from './svg'
import type { FigureView } from './view'

export interface FigureOptions {
  /** Override prefers-reduced-motion (default: read from the OS). */
  reducedMotion?: boolean
  /** Skip WebGL and draw the static SVG scatter. */
  forceFallback?: boolean
  /**
   * The page's "Flatten to 2D" / "Back to 3D" button. The figure wires it, keeps its label in
   * step with the mode and hides it when it falls back to the 2D SVG scatter.
   */
  flattenButton?: HTMLButtonElement | null
}

export interface FigureHandle {
  dispose(): void
  /** Run a keyword search (as if typed); returns matching ids, best first. */
  search(q: string): string[]
  /** Highlight an item, anchor the hover card on it and turn the figure towards it. */
  focusItem(id: string): void
  /** Focus the search input (the page-wide `/` and Ctrl/Cmd+K shortcut lives in main.ts). */
  focusSearch(): void
  /** Start Nearest Neighbour (loads it on demand); no-op while a game is running. */
  startGame(): Promise<void>
  /** Flatten to the 2D map (true) or go back to the 3D orbit (false); returns whether it is flat now. No-op on the SVG fallback. */
  setFlat(flat: boolean): boolean
}

const PICK_RADIUS_PX = 14
const TOUCH_PICK_RADIUS_PX = 24
const CLICK_SLOP_PX = 5
const ROTATE_LAMBDA = 9
const SWAY_LAMBDA = 1.5
const IDLE_AFTER_MS = 1800
/** Grace period for the pointer to travel from a dot to its card before the card hides. */
const CARD_GRACE_MS = 220
/** Extra room between the "your pick" label and its ring. */
const PICK_LABEL_EXTRA_PX = 4
const NUDGE_TICK_MS = 1000
/** Weight of "nearer labels first" in the 3D label order (list positions per full fade). */
const DEPTH_ORDER_STRENGTH = 12
const TAU = Math.PI * 2
const FLATTEN_LABEL = 'Flatten to 2D'
const UNFLATTEN_LABEL = 'Back to 3D'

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
  // The views draw the cloud stretched to fill the plot (the UMAP box is rarely full in x and y).
  const spread = spreadFactors(items.map((it) => it.position))
  const viewItems = items.map((it) => ({ ...it, position: spreadPosition(it.position, spread) }))
  const viewAnchors = clusterAnchors.map((p) => spreadPosition(p, spread))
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
  const axisZ = h('span', 'fig1__axis fig1__axis--z', 'UMAP-3')
  axisZ.setAttribute('aria-hidden', 'true')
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
  input.placeholder = `search ${n} vectors · or type play`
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
  const links: HTMLAnchorElement[] = []
  // The game's keyboard and screen-reader way in (sighted visitors type "> play").
  const playButton = h('button', 'fig1__list-button fig1__list-play', 'Play Nearest Neighbour')
  playButton.type = 'button'
  list.append(playButton)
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
        links[i] = a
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

  // Nearest Neighbour: the dashed pick → neighbour line and the game's own layer. The line
  // sits above the dots and the labels (the layout keeps labels off it) and under the cards.
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const gameLine = document.createElementNS(SVG_NS, 'svg')
  gameLine.setAttribute('class', 'fig1__game-line')
  gameLine.setAttribute('aria-hidden', 'true')
  const gameLineEl = document.createElementNS(SVG_NS, 'line')
  gameLine.append(gameLineEl)
  const gameLayer = h('div', 'nn-layer')
  gameLayer.hidden = true

  // The one-time nudge under the plot: "think you can read embeddings? ▶ play".
  const nudge = h('p', 'fig1__nudge')
  nudge.hidden = true
  const nudgePlay = h('button', 'fig1__nudge-play', '▶︎ play')
  nudgePlay.type = 'button'
  nudgePlay.setAttribute('aria-label', 'Play Nearest Neighbour')
  nudge.append(h('span', 'fig1__nudge-text', 'think you can read embeddings?'), nudgePlay)

  plot.append(canvasLayer, labelLayer, gameLine, card, searchRow, axisX, axisY, axisZ, gameLayer)
  root.append(plot, nudge, status, list)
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
  // 3D orbit: is3D is the mode the visitor asked for, depth (1 = 3D .. 0 = flat) what is on screen.
  let is3D = true
  let depth = 1
  let anim: { from: Pose; to: Pose; elapsed: number } | null = null
  const animPose: Pose = { yaw: 0, pitch: 0, depth: 0 }
  /** Angular velocity of the orbit after a release (rad/s). */
  const spin = { yaw: 0, pitch: 0 }
  let lastMoveAt = 0
  /** Was the figure 3D when the game started (so leaving the game can bring the depth back)? */
  let restore3D = false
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
  let reserved: Rect[] = []
  /** The round card, in plot px (the hover preview line runs to its nearest corner). */
  let gameCard: Rect | null = null
  const lineSeg = allocSegment()
  const corner = { x: 0, y: 0 }
  /** The pick → neighbour segment the label layout avoids, or null. */
  let avoidSeg: Segment | null = null
  let game: NNController | null = null
  let look: GameLook | null = null
  let gameLoading = false
  let lookPick = -1
  let lookBest = -1
  let lookHidden = -1

  const screen: ScreenPoint[] = items.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
  const clusterScreen: ScreenPoint[] = clusterIds.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
  const L = allocLabels(n + clusterIds.length)
  for (let k = 0; k < clusterIds.length; k++) L.mode[n + k] = MODE_CLUSTER
  const baseR = new Float32Array(n)
  const fadeAll = new Float32Array(L.n).fill(1)
  const lastFade = new Float32Array(L.n).fill(NaN)
  const placeOrder: number[] = []
  const zRect: Rect = { x: -1000, y: -1000, w: 0, h: 0 }
  let reservedAll: Rect[] = [zRect]
  const lastX = new Float32Array(L.n).fill(NaN)
  const lastY = new Float32Array(L.n).fill(NaN)
  const lastVis = new Uint8Array(L.n).fill(2)
  const labelEls: HTMLElement[] = [...labels, ...clusterLabels]

  // ---------- view ----------
  let view: FigureView = createView()
  if (view.kind === 'webgl') {
    cur.yaw = target.yaw = POSE_3D.yaw
    cur.pitch = target.pitch = POSE_3D.pitch
  } else {
    is3D = false
    depth = 0
  }

  function createView(forceSvg = false): FigureView {
    if (!opts.forceFallback && !forceSvg) {
      const canvas = h('canvas', 'fig1__canvas')
      canvas.setAttribute('aria-hidden', 'true')
      const ctx = webgl2(canvas)
      if (ctx) {
        try {
          const v = new GLView(canvas, ctx, viewItems, viewAnchors)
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
    return new SVGView(canvasLayer, viewItems, viewAnchors)
  }

  function onContextLost(e: Event): void {
    e.preventDefault()
    if (view.kind !== 'webgl') return
    // Swap to the static scatter rather than leave a blank figure.
    view.dispose()
    canvasLayer.replaceChildren()
    view = createView(true)
    is3D = false
    depth = 0
    anim = null
    spin.yaw = spin.pitch = 0
    cur.yaw = target.yaw = cur.pitch = target.pitch = 0
    syncFlattenButton()
    view.resize(width, height)
    view.setStyles(styles)
    markDirty()
  }

  // ---------- styles / labels ----------
  function applyState(): void {
    if (look) gameStyles(items, look, hovered, styles)
    else pointStyles(items, search, hovered, styles)
    view.setStyles(styles)
    order = look ? gameLabelOrder(items, look, hovered) : labelOrder(items, search, hovered)
    for (let k = 0; k < clusterIds.length; k++) order.push(n + k)
    const revealing = look !== null && look.phase !== 'prompt'
    items.forEach((it, i) => {
      const lab = labels[i]
      const hot = look ? revealing && i === lookBest : search.best === it.id
      const pick = revealing && i === lookPick && i !== lookBest
      const text = pick ? `your pick: ${it.title}` : it.title
      if (lab.textContent !== text) lab.textContent = text
      lab.classList.toggle('is-hot', hot)
      lab.classList.toggle('is-pick', pick)
      lab.classList.toggle('is-hover', i === hovered && !revealing)
      lab.classList.toggle('is-dim', styles.alpha[i] < 1 && !pick)
      L.forced[i] = hot || pick || i === hovered ? 1 : 0
      L.wide[i] = it.kind === 'project' ? 1 : 0
      // The pick's label keeps clear of its ring (and the italic overhang).
      baseR[i] = styles.size[i] / 2 + (pick ? PICK_LABEL_EXTRA_PX : 0)
      L.r[i] = baseR[i] * view.scale[i]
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
    if (!it || panel.isOpen || look) {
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
    const cues = depth > 0.01
    for (let i = 0; i < n; i++) {
      const p = screen[i]
      const f = cues ? view.fade[i] : 1
      // Far labels drop out while 3D (forced ones - hot, hovered, picked - always stay).
      const ok = p.depth >= -1 && p.depth <= 1 && i !== lookHidden && (!cues || L.forced[i] === 1 || f >= LABEL_MIN_FADE)
      L.x[i] = ok ? p.x : NaN
      L.y[i] = ok ? p.y : NaN
      L.r[i] = baseR[i] * (cues ? view.scale[i] : 1)
      fadeAll[i] = L.forced[i] ? 1 : f
    }
    placeGameLine()
    for (let k = 0; k < clusterIds.length; k++) {
      const p = clusterScreen[k]
      const f = cues ? view.clusterFade[k] : 1
      const ok = p.depth >= -1 && p.depth <= 1 && (!cues || f >= LABEL_MIN_FADE)
      L.x[n + k] = ok ? p.x : NaN
      L.y[n + k] = ok ? p.y : NaN
      fadeAll[n + k] = f
    }
    placeAxisZ()
    // Nearer labels first, so far ones give way when they collide.
    const o = cues ? depthOrder(order, fadeAll, L.forced, DEPTH_ORDER_STRENGTH * depth, placeOrder) : order
    layoutLabels(L, o, width, height, reservedAll, avoidSeg)
    for (let i = 0; i < L.n; i++) {
      const vis = L.visible[i]
      const elx = labelEls[i]
      const fd = fadeAll[i]
      if (vis && Math.abs(fd - lastFade[i]) > 0.02) {
        elx.style.setProperty('--fade', fd.toFixed(2))
        lastFade[i] = fd
      }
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

  /** "UMAP-3" rides the box edge that runs along z; hidden when flat. It also reserves its box from the labels. */
  function placeAxisZ(): void {
    const p = view.zAxis
    const show = depth > 0.05 && p.x === p.x
    axisZ.style.opacity = show ? String(Math.min(1, depth).toFixed(2)) : '0'
    if (!show) {
      zRect.x = zRect.y = -1000
      zRect.w = zRect.h = 0
      return
    }
    const w = axisZ.offsetWidth
    const hh = axisZ.offsetHeight
    zRect.w = w
    zRect.h = hh
    zRect.x = Math.min(Math.max(0, p.x + 8), Math.max(0, width - w - 2))
    zRect.y = Math.min(Math.max(0, p.y + 2), Math.max(0, height - hh - 2))
    axisZ.style.transform = `translate(${zRect.x.toFixed(1)}px, ${zRect.y.toFixed(1)}px)`
  }

  /**
   * Every frame, from the freshly projected dots: the reveal's pick → neighbour line, or
   * during a round the faint preview from the hovered dot to the round card.
   */
  function placeGameLine(): void {
    avoidSeg = null
    let seg: Segment | null = null
    let ghost = false
    if (look && look.phase !== 'prompt' && lookPick >= 0 && lookBest >= 0 && lookPick !== lookBest) {
      seg = connector(screen[lookPick], screen[lookBest], styles.size[lookPick] / 2, styles.size[lookBest] / 2, 1, lineSeg)
      avoidSeg = seg
    } else if (look && look.phase === 'prompt' && gameCard && hovered >= 0 && hovered !== lookHidden && hoverSource === 'pointer') {
      const c = nearestCorner(gameCard, screen[hovered], corner)
      seg = connector(screen[hovered], c, styles.size[hovered] / 2, 0, 1, lineSeg)
      ghost = seg !== null
    }
    gameLine.classList.toggle('is-shown', seg !== null)
    gameLine.classList.toggle('is-ghost', ghost)
    if (!seg) return
    gameLineEl.setAttribute('x1', seg.x1.toFixed(1))
    gameLineEl.setAttribute('y1', seg.y1.toFixed(1))
    gameLineEl.setAttribute('x2', seg.x2.toFixed(1))
    gameLineEl.setAttribute('y2', seg.y2.toFixed(1))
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
    const spinning = spin.yaw !== 0 || spin.pitch !== 0
    const idle = !look && !reduced && view.kind === 'webgl' && !interacting && !anim && !spinning && now - lastInteraction > IDLE_AFTER_MS
    if (reduced) {
      cur.yaw = target.yaw
      cur.pitch = target.pitch
      swayWeight = 0
    } else if (anim) {
      // Flatten / unflatten: yaw, pitch and depth are driven together on one eased clock.
      anim.elapsed += dt
      flattenPose(anim.from, anim.to, anim.elapsed, FLATTEN_S, animPose)
      cur.yaw = target.yaw = animPose.yaw
      cur.pitch = target.pitch = animPose.pitch
      depth = animPose.depth
      swayWeight = damp(swayWeight, 0, SWAY_LAMBDA, dt)
      if (anim.elapsed >= FLATTEN_S) finishAnim()
    } else {
      if (spinning && !drag) {
        // Inertia after a release: the target keeps turning and the damping smooths it.
        const y = inertiaStep(target.yaw, spin.yaw, dt)
        target.yaw = y.angle
        spin.yaw = y.vel
        const p = inertiaStep(target.pitch, spin.pitch, dt)
        target.pitch = p.angle
        spin.pitch = p.vel
        if (Math.abs(target.pitch) >= MAX_PITCH_3D) {
          target.pitch = Math.sign(target.pitch) * MAX_PITCH_3D
          spin.pitch = 0
        }
        touch()
      }
      cur.yaw = damp(cur.yaw, target.yaw, ROTATE_LAMBDA, dt)
      cur.pitch = damp(cur.pitch, target.pitch, ROTATE_LAMBDA, dt)
      swayWeight = damp(swayWeight, idle ? 1 : 0, SWAY_LAMBDA, dt)
      if (swayWeight > 1e-3) swayT += dt
    }
    if (!drag && Math.abs(cur.yaw) > TAU) {
      // Keep yaw bounded after many spins (the picture is identical).
      const k = Math.round(cur.yaw / TAU) * TAU
      cur.yaw -= k
      target.yaw -= k
      if (anim) {
        anim.from.yaw -= k
        anim.to.yaw -= k
      }
    }
    view.setDepth(depth)
    shown.yaw = cur.yaw + swayYaw(swayT, swayWeight)
    shown.pitch = cur.pitch
    view.frame(shown, screen, clusterScreen)
    placeLabels()
    dirty = false
    const moving =
      Math.abs(cur.yaw - target.yaw) > 1e-4 || Math.abs(cur.pitch - target.pitch) > 1e-4 || anim !== null || spin.yaw !== 0 || spin.pitch !== 0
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

  // ---------- 3D / flat ----------
  const homePose = (): Rotation => (is3D ? { yaw: POSE_3D.yaw, pitch: POSE_3D.pitch } : { yaw: 0, pitch: 0 })

  function finishAnim(): void {
    if (!anim) return
    cur.yaw = target.yaw = anim.to.yaw
    cur.pitch = target.pitch = anim.to.pitch
    depth = anim.to.depth
    anim = null
    // A flattened map is limited to ±35°: drop the whole turns the flatten animation unwound.
    const turns = nearestTurn(cur.yaw)
    cur.yaw -= turns
    target.yaw -= turns
  }

  function syncFlattenButton(): void {
    const b = opts.flattenButton
    if (!b) return
    b.hidden = view.kind !== 'webgl'
    b.textContent = is3D ? FLATTEN_LABEL : UNFLATTEN_LABEL
    b.disabled = game !== null || gameLoading
  }

  /** Switch between the 3D orbit (true) and the flattened 2D map (false): eased over ~0.8s, snapped for reduced motion. */
  function setMode(next3D: boolean, announce = true): void {
    if (view.kind !== 'webgl' || next3D === is3D) return
    is3D = next3D
    spin.yaw = spin.pitch = 0
    const from: Pose = { yaw: cur.yaw, pitch: cur.pitch, depth }
    const to: Pose = next3D
      ? { yaw: POSE_3D.yaw, pitch: POSE_3D.pitch, depth: 1 }
      : { yaw: nearestTurn(cur.yaw), pitch: 0, depth: 0 }
    anim = { from, to, elapsed: 0 }
    if (reduced) finishAnim()
    touch()
    syncFlattenButton()
    if (announce) status.textContent = next3D ? 'Back to the 3D view. Drag to orbit.' : 'Flattened to the 2D map.'
    markDirty()
  }

  /** Back to the home pose of the current mode (front view when flat). */
  function resetView(): void {
    const home = homePose()
    spin.yaw = spin.pitch = 0
    if (anim) {
      anim.to.yaw = home.yaw
      anim.to.pitch = home.pitch
      return
    }
    // The shortest way round, not a long unwind of the spins so far.
    target.yaw = home.yaw + nearestTurn(target.yaw)
    target.pitch = home.pitch
    if (reduced) {
      cur.yaw = target.yaw
      cur.pitch = target.pitch
    }
  }

  function onFlattenClick(): void {
    if (game || gameLoading) return
    setMode(!is3D)
  }

  // ---------- hover / select ----------
  function setHover(i: number, source: HoverSource): void {
    if (i === hovered && source === hoverSource) return
    if (i >= 0 && source === 'pointer') nudgeHovered = true
    hovered = i
    hoverSource = source
    root.classList.toggle('is-pointing', i >= 0 && source === 'pointer')
    applyState()
  }

  function frameTo(i: number): void {
    if (view.kind !== 'webgl') return
    spin.yaw = spin.pitch = 0
    if (is3D) orbitToward(view.local(i), anim ? anim.to.yaw : target.yaw, anim ? animPose : target)
    else rotationToward(view.local(i), anim ? animPose : target)
    if (anim) {
      anim.to.yaw = animPose.yaw
      anim.to.pitch = animPose.pitch
    }
    if (reduced) {
      finishAnim()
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
    const parsed = parseLaunch(q)
    search = parsed.play ? EMPTY_SEARCH : searchState(parsed.query, items)
    const launch = parsed.play ? PLAY_TARGET : launchTarget(search, items)
    const hintText = launchHint(launch)
    if (hintText) {
      const key = h('span', 'fig1__hint-key', '↵')
      hint.replaceChildren(key, ` ${hintText}`)
    } else {
      hint.replaceChildren()
    }
    if (parsed.play) {
      status.textContent = 'Press Enter to play Nearest Neighbour, a five-round game in this figure.'
    } else if (!search.query) {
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
    if (game) return
    runSearch(input.value)
  }

  function onSearchKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (parseLaunch(input.value).play) {
        void startGame()
        return
      }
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
        resetView()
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
  /** Free orbit (unlimited yaw, ±60° pitch) while 3D and settled; the flattened map keeps the old ±35° / ±20°. */
  const freeOrbit = () => is3D && !anim

  function localPoint(e: PointerEvent): { x: number; y: number } {
    const r = plot.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function pickAt(x: number, y: number, pointerType = 'mouse'): number {
    return pickNearest(screen, x, y, pointerType === 'touch' ? TOUCH_PICK_RADIUS_PX : PICK_RADIUS_PX)
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || searchRow.contains(e.target as Node) || card.contains(e.target as Node)) return
    spin.yaw = spin.pitch = 0 // grabbing the cloud stops it
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: { yaw: target.yaw, pitch: target.pitch }, moved: false }
    lastMoveAt = e.timeStamp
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
        if (freeOrbit()) {
          const py = target.yaw
          const pp = target.pitch
          orbitDrag(drag.start, dx, dy, DRAG_RAD_PER_PX, target)
          const dtS = (e.timeStamp - lastMoveAt) / 1000
          spin.yaw = trackVelocity(spin.yaw, target.yaw - py, dtS)
          spin.pitch = trackVelocity(spin.pitch, target.pitch - pp, dtS)
          lastMoveAt = e.timeStamp
        } else {
          dragRotation(drag.start, dx, dy, target)
        }
        touch()
        markDirty()
        return
      }
    }
    if (e.pointerType === 'touch' && !drag) return
    if (gameLayer.contains(e.target as Node)) return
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
    const since = e.timeStamp - lastMoveAt
    spin.yaw = freeOrbit() && wasDrag ? releaseVelocity(spin.yaw, since, reduced) : 0
    spin.pitch = freeOrbit() && wasDrag ? releaseVelocity(spin.pitch, since, reduced) : 0
    if (spin.yaw !== 0 || spin.pitch !== 0) markDirty()
    root.classList.remove('is-dragging')
    if (plot.hasPointerCapture?.(e.pointerId)) plot.releasePointerCapture(e.pointerId)
    touch()
    if (wasDrag) return
    const p = localPoint(e)
    const i = pickAt(p.x, p.y, e.pointerType)
    if (game) {
      // While playing, a click or tap on a dot is a guess; nothing opens.
      if (i >= 0 && i !== lookHidden) game.guess(items[i].id, false)
      return
    }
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
    spin.yaw = spin.pitch = 0
    root.classList.remove('is-dragging')
  }

  function onPointerLeave(): void {
    maybeNudge('leave')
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
    if (game) return
    const i = Number((e.target as HTMLElement).dataset.index)
    if (Number.isInteger(i)) setHover(i, 'focus')
  }
  function onListBlur(): void {
    if (hoverSource === 'focus') setHover(-1, 'focus')
  }
  function onListClick(e: MouseEvent): void {
    const t = e.target as Element
    if (t.closest('.fig1__list-play')) {
      void startGame()
      return
    }
    if (game) {
      // While playing, every entry is a guess and project links don't open.
      const entry = t.closest<HTMLElement>('[data-index]')
      const gi = Number(entry?.dataset.index)
      if (!entry || !Number.isInteger(gi)) return
      e.preventDefault()
      game.guess(items[gi].id, true)
      return
    }
    // Project links open by themselves; only the buttons need handling.
    const b = (e.target as Element).closest<HTMLButtonElement>('.fig1__list-button')
    const i = Number(b?.dataset.index)
    if (b && Number.isInteger(i)) openPanel(i)
  }

  // ---------- the one-time nudge ----------
  let nudgeHovered = false
  let nudgeVisibleMs = 0
  let nudgeDone = nudgeSeen()
  const nudgeTimer = nudgeDone ? 0 : window.setInterval(() => maybeNudge('tick'), NUDGE_TICK_MS)

  function maybeNudge(event: NudgeEvent): void {
    if (event === 'tick' && running()) nudgeVisibleMs += NUDGE_TICK_MS
    const state = { seen: nudgeDone, playing: game !== null || gameLoading, hovered: nudgeHovered, visibleMs: nudgeVisibleMs }
    if (!shouldNudge(state, event)) return
    nudgeDone = true
    window.clearInterval(nudgeTimer)
    markNudgeSeen()
    nudge.hidden = false
  }

  function endNudge(): void {
    nudgeDone = true
    window.clearInterval(nudgeTimer)
    nudge.hidden = true
  }

  function onNudgeClick(): void {
    void startGame()
  }

  // ---------- observers ----------
  function measure(): void {
    width = plot.clientWidth || 1
    height = plot.clientHeight || 1
    view.resize(width, height)
    // Labels keep clear of the search row, or in the game of the round card and the reveal
    // block (its score and button; the whole end card).
    const pr = plot.getBoundingClientRect()
    const rel = (e: Element): Rect => {
      const r = e.getBoundingClientRect()
      return { x: r.left - pr.left - plot.clientLeft, y: r.top - pr.top - plot.clientTop, w: r.width, h: r.height }
    }
    const cardEl = look ? gameLayer.querySelector('.nn-card:not([hidden])') : null
    gameCard = cardEl ? rel(cardEl) : null
    const boxes: Element[] = look ? (cardEl ? [cardEl] : []) : [searchRow]
    const result = look ? gameLayer.querySelector('.nn-result:not([hidden])') : null
    if (result) boxes.push(...(result.classList.contains('nn-result--end') ? [result] : Array.from(result.children)))
    reserved = boxes.map(rel)
    reservedAll = [...reserved, zRect]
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
  nudgePlay.addEventListener('click', onNudgeClick)
  opts.flattenButton?.addEventListener('click', onFlattenClick)
  syncFlattenButton()
  const fontsReady = document.fonts?.ready
  fontsReady?.then(() => {
    if (!disposed) {
      measureLabels()
      markDirty()
    }
  })

  measure()
  applyState()

  // ---------- Nearest Neighbour (src/games/nn, loaded on demand) ----------
  function setLook(l: GameLook): void {
    look = l
    lookPick = l.pick ? indexOf(l.pick) : -1
    lookBest = l.best ? indexOf(l.best) : -1
    lookHidden = l.hidden ? indexOf(l.hidden) : -1
    buttons.forEach((b, i) => {
      const li = b.closest('li')
      if (li) li.hidden = i === lookHidden
    })
    gameLine.classList.toggle('is-animated', !reduced && l.phase === 'reveal')
    applyState()
    measure()
  }

  function labelList(playing: boolean): void {
    items.forEach((it, i) => {
      const b = buttons[i]
      const a = links[i]
      if (playing) {
        b.setAttribute('aria-label', `Guess ${it.title}`)
        a?.setAttribute('aria-label', `Guess ${it.title}`)
      } else {
        if (a) b.setAttribute('aria-label', `${it.title} details`)
        else b.removeAttribute('aria-label')
        a?.removeAttribute('aria-label')
        b.closest('li')?.removeAttribute('hidden')
      }
    })
    playButton.hidden = playing
  }

  function onGameKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && game) {
      e.preventDefault()
      exitGame()
    }
  }

  async function startGame(): Promise<void> {
    if (game || gameLoading || disposed) return
    gameLoading = true
    // Playing once is the point of the nudge; it never shows (again) after that.
    markNudgeSeen()
    endNudge()
    status.textContent = 'Loading Nearest Neighbour…'
    syncFlattenButton()
    let mod: typeof import('../games/nn/game')
    try {
      mod = await import('../games/nn/game')
    } catch {
      gameLoading = false
      status.textContent = 'The game could not load. Try again in a moment.'
      return
    }
    gameLoading = false
    syncFlattenButton()
    if (disposed || game) return
    panel.close()
    armed = -1
    cancelGrace()
    // The game plays on the flat 2D map (clean guesses, no hidden or foreshortened dots); leaving restores the depth.
    restore3D = is3D
    if (is3D) setMode(false, false)
    input.value = ''
    runSearch('')
    hovered = -1
    root.classList.remove('is-pointing')
    root.classList.add('is-playing')
    labelList(true)
    document.addEventListener('keydown', onGameKey)
    game = mod.startNearestNeighbour({
      items,
      layer: gameLayer,
      announce: (text) => {
        status.textContent = text
      },
      setLook,
      exit: exitGame,
      seed: Math.floor(Math.random() * 2 ** 32),
    })
    syncFlattenButton()
    game.focus()
  }

  function exitGame(): void {
    if (!game) return
    const hadFocus = root.contains(document.activeElement)
    game.dispose()
    game = null
    look = null
    lookPick = lookBest = lookHidden = -1
    document.removeEventListener('keydown', onGameKey)
    root.classList.remove('is-playing')
    gameLine.classList.remove('is-shown', 'is-animated')
    labelList(false)
    input.value = ''
    hovered = -1
    runSearch('')
    resetView()
    if (restore3D) setMode(true, false)
    restore3D = false
    syncFlattenButton()
    measure()
    status.textContent = 'Left Nearest Neighbour.'
    if (hadFocus) input.focus({ preventScroll: true })
  }

  function focusItem(id: string): void {
    exitGame()
    const i = indexOf(id)
    if (i < 0) return
    setHover(i, 'api')
    frameTo(i)
    status.textContent = showingText(items[i].title)
  }

  return {
    search(q: string): string[] {
      exitGame()
      input.value = q
      return runSearch(q)
    },
    focusItem,
    focusSearch(): void {
      input.focus({ preventScroll: true })
      input.select()
    },
    startGame,
    setFlat(flat: boolean): boolean {
      if (!game && !gameLoading) setMode(!flat)
      return !is3D
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      game?.dispose()
      game = null
      document.removeEventListener('keydown', onGameKey)
      cancelAnimationFrame(raf)
      raf = 0
      window.clearTimeout(idleTimer)
      window.clearInterval(nudgeTimer)
      nudgePlay.removeEventListener('click', onNudgeClick)
      opts.flattenButton?.removeEventListener('click', onFlattenClick)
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

