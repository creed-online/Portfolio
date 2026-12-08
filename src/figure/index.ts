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
import { depthOrder, edgeLabelPose, labelDepthVisible, orbitToward, rotatedRect, type EdgePose } from './orbit'
import {
  allocPose,
  buildPath,
  canFly,
  copyPose,
  FLY_LABEL,
  tourButton,
  ownsFlightKey,
  tourStart,
  flightPose,
  legDone,
  pathStops,
  shouldAdvance,
  STOP_S,
  stepIndex,
  stopCaption,
  stopStatus,
  type CamPose,
  type FlightStop,
} from './flight'
import { BUSY_TITLE, ViewMode } from './mode'
import { damp, swayYaw, type Rotation } from './rotation'
import {
  allocStyles,
  DIM_ALPHA,
  dotSize,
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
import {
  canEmbed,
  computeYou,
  dispatchVisit,
  embedDetail,
  embedOnEnter,
  EVENT_EMBED,
  EVENT_FOCUS,
  EVENT_UNEMBED,
  fmtScore,
  focusDetail,
  loadingText,
  LOAD_TIMEOUT_MS,
  LOADING_TEXT,
  raceTimeout,
  TIMED_OUT,
  TOP_K,
  youCaption,
  youStatus,
  type Embedder,
  type YouResult,
} from './you'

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
  /** The header "Fly through" button: starts a guided tour from the first project. */
  flyButton?: HTMLButtonElement | null
  /** The figure's <figcaption>: becomes "Fig. 1b. You, embedded. Nearest: ..." while a sentence is placed. */
  caption?: HTMLElement | null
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
  /** Viewport position (CSS px) of an item's dot, or null if unknown or behind the camera. */
  screenPoint(id: string): { x: number; y: number } | null
}

const PICK_RADIUS_PX = 14
const TOUCH_PICK_RADIUS_PX = 24
const CLICK_SLOP_PX = 5
const SWAY_LAMBDA = 1.5
const IDLE_AFTER_MS = 1800
/** Grace period for the pointer to travel from a dot to its card before the card hides. */
const CARD_GRACE_MS = 220
/** Extra room between the "your pick" label and its ring. */
const PICK_LABEL_EXTRA_PX = 4
const NUDGE_TICK_MS = 1000
/** Weight of "nearer labels first" in the 3D label order (list positions per full fade). */
const DEPTH_ORDER_STRENGTH = 12
/** Px between a box edge and the axis label riding it. */
const EDGE_LABEL_OFFSET_PX = 16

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
  // While 3D, UMAP-1 and UMAP-2 ride the box edges (the fixed ones on the plot edges fade out).
  const edgeX = h('span', 'fig1__axis fig1__axis--edge', 'UMAP-1 →')
  const edgeY = h('span', 'fig1__axis fig1__axis--edge', 'UMAP-2 →')
  edgeX.setAttribute('aria-hidden', 'true')
  edgeY.setAttribute('aria-hidden', 'true')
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

  // "You, embedded": thin infrared threads, the dot (drops in), score tags and a remove chip.
  const youLayer = h('div', 'fig1__you')
  youLayer.hidden = true
  const youSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  youSvg.setAttribute('class', 'fig1__you-lines')
  youSvg.setAttribute('aria-hidden', 'true')
  const youLines = Array.from({ length: TOP_K }, () => {
    const l = document.createElementNS('http://www.w3.org/2000/svg', 'line')
    youSvg.append(l)
    return l
  })
  const youScores = Array.from({ length: TOP_K }, () => {
    const s = h('span', 'fig1__you-score')
    s.setAttribute('aria-hidden', 'true')
    return s
  })
  const youDot = h('div', 'fig1__you-dot')
  const youCore = h('span', 'fig1__you-core')
  youCore.setAttribute('aria-hidden', 'true')
  const youTag = h('span', 'fig1__you-tag', 'you')
  const youRemove = h('button', 'fig1__you-remove', '×')
  youRemove.type = 'button'
  youRemove.setAttribute('aria-label', 'Remove me from the figure')
  youRemove.title = 'Remove me'
  youTag.append(youRemove)
  youDot.append(youCore, youTag)
  youLayer.append(youSvg, ...youScores, youDot)

  // Fly-through: one editorial caption card per stop, with step controls.
  const flightEl = h('div', 'fig1__flight')
  flightEl.hidden = true
  flightEl.setAttribute('role', 'group')
  flightEl.setAttribute('aria-label', 'Fly-through')
  const flightKicker = h('p', 'fig1__flight-kicker')
  const flightTitle = h('p', 'fig1__flight-title')
  const flightSummary = h('p', 'fig1__flight-summary')
  const flightSim = h('p', 'fig1__flight-sim')
  const flightBar = h('div', 'fig1__flight-bar')
  const flightBtn = (label: string, text: string): HTMLButtonElement => {
    const b = h('button', 'fig1__flight-btn', text)
    b.type = 'button'
    b.setAttribute('aria-label', label)
    return b
  }
  const flightPrev = flightBtn('Previous stop', '← prev')
  const flightNext = flightBtn('Next stop', 'next →')
  const flightAuto = flightBtn('Auto-advance', '▶ auto')
  flightAuto.setAttribute('aria-pressed', 'false')
  const flightExit = flightBtn('Exit fly-through (Escape)', 'exit ✕')
  flightBar.append(flightPrev, flightNext, flightAuto, flightExit)
  flightEl.append(flightKicker, flightTitle, flightSummary, flightSim, flightBar)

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
  const cardFly = h('button', 'fig1__card-fly', `${FLY_LABEL} →`)
  cardFly.type = 'button'
  cardFly.tabIndex = -1 // pointer helper; the keyboard list has a Fly through button per item
  card.append(cardInfo, cardPaper, cardMeta, cardTitle, cardSummary, cardLaunch, cardFly, cardActions)

  const status = h('p', 'fig1__sr')
  status.id = `${searchId}-status`
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')

  const list = h('nav', 'fig1__list fig1__sr-focusable')
  list.setAttribute('aria-label', 'Fig. 1 items by cluster')
  const buttons: HTMLButtonElement[] = []
  const links: HTMLAnchorElement[] = []
  const flyButtons: HTMLButtonElement[] = []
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
      const fly = h('button', 'fig1__list-fly', FLY_LABEL)
      fly.type = 'button'
      fly.setAttribute('aria-label', `${FLY_LABEL} from ${it.title}`)
      fly.dataset.fly = String(i)
      flyButtons[i] = fly
      li.append(' ', fly)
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

  plot.append(canvasLayer, labelLayer, youLayer, gameLine, flightEl, card, searchRow, axisX, axisY, axisZ, edgeX, edgeY, gameLayer)
  root.append(plot, nudge, status, list)
  el.replaceChildren(root)

  // ---------- state ----------
  let search: SearchState = EMPTY_SEARCH
  let hovered = -1
  let hoverSource: HoverSource = 'pointer'
  const styles = allocStyles(n)
  let order: number[] = []
  const shown: Rotation = { yaw: 0, pitch: 0 }
  let edgeXSize = { w: 0, h: 0 }
  let edgeYSize = { w: 0, h: 0 }
  let lastAxisW = 0
  let lastAxisH = 0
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
  let lookPick = -1
  let lookBest = -1
  let lookHidden = -1
  /** The placed "you" dot: the result and its position in the stretched view space. */
  let you: { result: YouResult; pos: [number, number, number] } | null = null
  let embedSeq = 0
  let embedding = false
  /** A hint line that replaces the live search hint (loading / placed), or null. */
  let hintNote: string | null = null
  const youScreen: ScreenPoint = { x: NaN, y: NaN, depth: Infinity }
  const youSeg = allocSegment()
  const youLast = new Float32Array(TOP_K * 4 + 2).fill(NaN)
  const youScoreLast = new Float32Array(TOP_K * 2 + TOP_K * 4 + 2).fill(NaN)
  const captionHome = opts.caption?.innerHTML ?? null
  let lastFocusId = ''
  interface Leg {
    from: CamPose
    to: CamPose
    t: number
    dur: number
    leaving: boolean
  }
  interface Flight {
    path: number[]
    stops: FlightStop[]
    at: number
    leg: Leg | null
    auto: boolean
    dwell: number
    /** Flying back to the fitted view: the dimming is already gone. */
    exiting: boolean
  }
  let flight: Flight | null = null
  const flightNow = allocPose()
  const rotOut: Rotation = { yaw: 0, pitch: 0 }
  let lastFocusAt = -Infinity

  const screen: ScreenPoint[] = items.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
  const clusterScreen: ScreenPoint[] = clusterIds.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
  const L = allocLabels(n + clusterIds.length)
  for (let k = 0; k < clusterIds.length; k++) L.mode[n + k] = MODE_CLUSTER
  const baseR = new Float32Array(n)
  const fadeAll = new Float32Array(L.n).fill(1)
  const lastFade = new Float32Array(L.n).fill(NaN)
  const placeOrder: number[] = []
  const zRect: Rect = { x: -1000, y: -1000, w: 0, h: 0 }
  const edgeXRect: Rect = { x: -1000, y: -1000, w: 0, h: 0 }
  const edgeYRect: Rect = { x: -1000, y: -1000, w: 0, h: 0 }
  /** The dot and the three score tags, so item labels keep clear of them (mutated in place each frame). */
  const youRects: Rect[] = Array.from({ length: TOP_K + 1 }, () => ({ x: -1000, y: -1000, w: 0, h: 0 }))
  const flightRect: Rect = { x: -1000, y: -1000, w: 0, h: 0 }
  let reservedAll: Rect[] = [zRect, edgeXRect, edgeYRect, ...youRects, flightRect]
  const lastX = new Float32Array(L.n).fill(NaN)
  const lastY = new Float32Array(L.n).fill(NaN)
  const lastVis = new Uint8Array(L.n).fill(2)
  const labelEls: HTMLElement[] = [...labels, ...clusterLabels]

  // ---------- view ----------
  let view: FigureView = createView()
  /** The 3D / flat / game state machine (see mode.ts); cur, target and spin are its live objects. */
  const vm = new ViewMode(view.kind === 'webgl', reduced)
  const { cur, target } = vm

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
    exitFlight(true)
    // Swap to the static scatter rather than leave a blank figure.
    view.dispose()
    canvasLayer.replaceChildren()
    view = createView(true)
    vm.contextLost()
    flyButtons.forEach((b) => (b.hidden = true))
    syncFlattenButton()
    view.resize(width, height)
    view.setStyles(styles)
    markDirty()
  }

  // ---------- styles / labels ----------
  function applyState(): void {
    if (look) gameStyles(items, look, hovered, styles)
    else pointStyles(items, search, hovered, styles)
    const fl = flight && !flight.exiting ? flight : null
    if (fl && !look) applyFlightStyles(fl)
    view.setStyles(styles)
    order = look ? gameLabelOrder(items, look, hovered) : labelOrder(items, search, hovered)
    if (fl && !look) order = [...new Set([fl.path[fl.at], ...fl.path, ...order])]
    for (let k = 0; k < clusterIds.length; k++) order.push(n + k)
    const revealing = look !== null && look.phase !== 'prompt'
    items.forEach((it, i) => {
      const lab = labels[i]
      const hot = look ? revealing && i === lookBest : fl ? i === fl.path[fl.at] : search.best === it.id
      const pick = revealing && i === lookPick && i !== lookBest
      const text = pick ? `your pick: ${it.title}` : it.title
      if (lab.textContent !== text) lab.textContent = text
      lab.classList.toggle('is-hot', hot)
      lab.classList.toggle('is-pick', pick)
      lab.classList.toggle('is-hover', i === hovered && !revealing)
      lab.classList.toggle('is-dim', styles.alpha[i] < 1 && !pick)
      L.forced[i] = hot || pick || i === hovered || (you !== null && !look && you.result.indices.includes(i)) || (fl !== null && !look && fl.path.includes(i)) ? 1 : 0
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
    if (!it || panel.isOpen || look || (flight && !flight.exiting)) {
      card.classList.remove('is-shown')
      return
    }
    cardFly.hidden = !canFly(view.kind === 'webgl', vm.busy)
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
    const depth = vm.depth
    const cues = depth > 0.01
    for (let i = 0; i < n; i++) {
      const p = screen[i]
      const f = cues ? view.fade[i] : 1
      // Far labels drop out while 3D (forced ones - hot, hovered, picked - always stay).
      const ok = p.depth >= -1 && p.depth <= 1 && i !== lookHidden && labelDepthVisible(f, L.forced[i] === 1, cues)
      L.x[i] = ok ? p.x : NaN
      L.y[i] = ok ? p.y : NaN
      L.r[i] = baseR[i] * (cues ? view.scale[i] : 1)
      fadeAll[i] = L.forced[i] ? 1 : f
    }
    placeGameLine()
    for (let k = 0; k < clusterIds.length; k++) {
      const p = clusterScreen[k]
      const f = cues ? view.clusterFade[k] : 1
      const ok = p.depth >= -1 && p.depth <= 1 && labelDepthVisible(f, false, cues)
      L.x[n + k] = ok ? p.x : NaN
      L.y[n + k] = ok ? p.y : NaN
      fadeAll[n + k] = f
    }
    placeAxes()
    frameYou()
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

  /**
   * The axis labels. While 3D, UMAP-1/2/3 ride the box edges (the fixed plot-edge labels fade out as depth
   * grows). UMAP-3 also reserves its box from the labels. Writes are skipped when nothing changed, and
   * label sizes come from the cache filled in measure(), so no layout is forced per frame.
   */
  const edgePose: EdgePose = { x: 0, y: 0, deg: 0, flipped: false }
  const axisCache = {
    z: { op: '', tf: '' },
    ex: { op: '', tf: '', flip: false },
    ey: { op: '', tf: '', flip: false },
    fixed: '',
  }
  function setOpacity(el: HTMLElement, c: { op: string }, v: number): void {
    const next = v <= 0.02 ? '0' : v.toFixed(2)
    if (c.op !== next) {
      c.op = next
      el.style.opacity = next
    }
  }

  function placeEdge(
    el: HTMLElement,
    c: { op: string; tf: string; flip: boolean },
    anchor: Parameters<typeof edgeLabelPose>[0],
    name: string,
    opacity: number,
    size: { w: number; h: number },
    rect: Rect,
  ): void {
    if (opacity <= 0.02 || !edgeLabelPose(anchor, EDGE_LABEL_OFFSET_PX, edgePose)) {
      setOpacity(el, c, 0)
      // Hidden label: its reserved rect collapses so it blocks nothing.
      rect.x = rect.y = -1000
      rect.w = rect.h = 0
      return
    }
    // The label is centred on (x, y) and turned, so reserve its rotated bounds.
    rotatedRect(edgePose.x, edgePose.y, size.w, size.h, edgePose.deg, rect)
    if (c.flip !== edgePose.flipped) {
      c.flip = edgePose.flipped
      el.textContent = c.flip ? `← ${name}` : `${name} →`
    }
    const tf = `translate(${edgePose.x.toFixed(1)}px, ${edgePose.y.toFixed(1)}px) translate(-50%, -50%) rotate(${edgePose.deg.toFixed(1)}deg)`
    if (tf !== c.tf) {
      c.tf = tf
      el.style.transform = tf
    }
    setOpacity(el, c, opacity)
  }

  function placeAxes(): void {
    const depth = vm.depth
    const fixed = depth >= 0.995 ? '0' : (1 - depth).toFixed(2)
    if (fixed !== axisCache.fixed) {
      axisCache.fixed = fixed
      axisX.style.opacity = fixed
      axisY.style.opacity = fixed
    }
    placeEdge(edgeX, axisCache.ex, view.edges.x, 'UMAP-1', depth, edgeXSize, edgeXRect)
    placeEdge(edgeY, axisCache.ey, view.edges.y, 'UMAP-2', depth, edgeYSize, edgeYRect)
    const p = view.zAxis
    const show = depth > 0.05 && p.x === p.x
    setOpacity(axisZ, axisCache.z, show ? depth : 0)
    if (!show) {
      zRect.x = zRect.y = -1000
      zRect.w = zRect.h = 0
      return
    }
    zRect.w = lastAxisW
    zRect.h = lastAxisH
    zRect.x = Math.min(Math.max(0, p.x + 8), Math.max(0, width - lastAxisW - 2))
    zRect.y = Math.min(Math.max(0, p.y + 2), Math.max(0, height - lastAxisH - 2))
    const tf = `translate(${zRect.x.toFixed(1)}px, ${zRect.y.toFixed(1)}px)`
    if (tf !== axisCache.z.tf) {
      axisCache.z.tf = tf
      axisZ.style.transform = tf
    }
  }

  function measureAxes(): void {
    edgeXSize = { w: edgeX.offsetWidth, h: edgeX.offsetHeight }
    edgeYSize = { w: edgeY.offsetWidth, h: edgeY.offsetHeight }
    lastAxisW = axisZ.offsetWidth
    lastAxisH = axisZ.offsetHeight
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
    const idle = !look && !flight && !reduced && view.kind === 'webgl' && !interacting && !vm.anim && !vm.spinning && now - lastInteraction > IDLE_AFTER_MS
    tickFlight(dt)
    const wasSpinning = vm.spinning
    vm.step(dt, drag !== null)
    if (wasSpinning && vm.spinning) touch()
    swayWeight = reduced ? 0 : damp(swayWeight, idle ? 1 : 0, SWAY_LAMBDA, dt)
    if (!reduced && swayWeight > 1e-3) swayT += dt
    view.setDepth(vm.depth)
    shown.yaw = cur.yaw + swayYaw(swayT, swayWeight)
    shown.pitch = cur.pitch
    view.frame(shown, screen, clusterScreen)
    placeLabels()
    dirty = false
    const moving = vm.moving || (flight !== null && (flight.leg !== null || flight.auto))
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
  function syncFlyButton(): void {
    const b = opts.flyButton
    if (!b) return
    const st = tourButton(view.kind === 'webgl', vm.busy, !!flight && !flight.exiting)
    b.hidden = st.hidden
    // The plane icon sits in an aria-hidden span; only the words change (and are the button's name).
    const label = b.querySelector<HTMLElement>('[data-fly-label]') ?? b
    if (label.textContent !== st.label) label.textContent = st.label
    b.classList.toggle('is-flying', st.label !== FLY_LABEL)
    if (st.disabled) {
      b.setAttribute('aria-disabled', 'true')
      b.title = BUSY_TITLE
    } else {
      b.removeAttribute('aria-disabled')
      b.removeAttribute('title')
    }
  }

  function onFlyClick(): void {
    if (flight && !flight.exiting) {
      exitFlight()
      status.textContent = 'Left the fly-through.'
      return
    }
    if (vm.busy) {
      status.textContent = BUSY_TITLE + '.'
      return
    }
    startFlight(tourStart(items))
    if (flight && !reduced) {
      // From the header it is a tour: advance on its own (the bar's auto button pauses it).
      flight.auto = true
      renderStop()
    }
  }

  function syncFlattenButton(): void {
    syncFlyButton()
    const b = opts.flattenButton
    if (!b) return
    const st = vm.button()
    b.hidden = st.hidden
    if (b.textContent !== st.label) b.textContent = st.label
    // aria-disabled (not disabled) while a game runs: still focusable, and the title says why.
    if (st.disabled) {
      b.setAttribute('aria-disabled', 'true')
      b.title = st.title
    } else {
      b.removeAttribute('aria-disabled')
      b.removeAttribute('title')
    }
  }

  function setMode(next3D: boolean, announce = true): void {
    if (flight && vm.is3D !== next3D) exitFlight(true)
    if (!vm.setMode(next3D)) return
    touch()
    syncFlattenButton()
    if (announce) status.textContent = next3D ? 'Back to the 3D view. Drag to orbit.' : 'Flattened to the 2D map.'
    markDirty()
  }

  function onFlattenClick(): void {
    if (vm.busy) {
      status.textContent = BUSY_TITLE + '.'
      return
    }
    setMode(!vm.is3D)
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
    vm.frameTo(view.local(i))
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
    visitFocus(items[i].id)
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
    const wantsEmbed = !parsed.play && !parsed.explicitOpen && embedOnEnter(parsed.query, search.ranked.length)
    const hintText = wantsEmbed ? 'embed me' : launchHint(launch)
    writeHint(hintText, !parsed.play && canEmbed(parsed.query), wantsEmbed)
    if (parsed.play) {
      status.textContent = 'Press Enter to play Nearest Neighbour, a five-round game in this figure.'
    } else if (!search.query) {
      status.textContent = ''
    } else if (wantsEmbed) {
      status.textContent = `${search.ranked.length === 0 ? `No matches for “${search.query}”.` : `${search.ranked.length} matches.`} Press Enter to embed it as a sentence and see where you land.`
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
    if (flight) exitFlight()
    hintNote = embedding ? hintNote : null
    runSearch(input.value)
  }

  /** The live hint under the input: "↵ <text>" plus, for any real text, a pointer-friendly "embed me" button. */
  function writeHint(text: string, offerEmbed: boolean, enterEmbeds: boolean): void {
    if (hintNote !== null) {
      hint.replaceChildren(hintNote)
      return
    }
    const parts: (string | Node)[] = []
    if (text) parts.push(h('span', 'fig1__hint-key', '↵'), ` ${text}`)
    if (offerEmbed && !enterEmbeds) {
      const b = h('button', 'fig1__hint-embed', text ? 'or embed me' : 'embed me')
      b.type = 'button'
      b.tabIndex = -1 // pointer helper; Enter on a sentence is the keyboard way
      parts.push(' ', b)
    }
    hint.replaceChildren(...parts)
  }

  function setHintNote(text: string | null): void {
    hintNote = text
    if (text !== null) hint.replaceChildren(text)
    else runSearch(input.value)
  }

  // ---------- You, embedded (feature: place a sentence in the cloud) ----------
  function visitFocus(id: string): void {
    const now = performance.now()
    if (id === lastFocusId && now - lastFocusAt < 250) return
    lastFocusId = id
    lastFocusAt = now
    dispatchVisit(window, EVENT_FOCUS, focusDetail(id))
  }

  function setCaption(r: YouResult | null): void {
    const cap = opts.caption
    if (!cap || captionHome === null) return
    if (!r) {
      cap.innerHTML = captionHome
      return
    }
    const c = youCaption(r)
    const label = h('b', '', c.label)
    const clear = h('button', 'fig1__you-clear', 'remove me')
    clear.type = 'button'
    clear.addEventListener('click', removeYou)
    cap.replaceChildren(label, c.text + ' ', clear)
  }

  /** Embed the sentence (loading the model on first use), then drop the dot in. */
  async function embedYou(raw: string): Promise<void> {
    const q = raw.trim()
    if (!canEmbed(q) || disposed) return
    if (game || vm.busy) {
      status.textContent = 'Finish or leave the game to embed a sentence.'
      return
    }
    const seq = ++embedSeq
    embedding = true
    setHintNote(LOADING_TEXT)
    status.textContent = 'Loading the embedding model, about 23 MB plus the runtime, once.'
    let embedder: Embedder | null = null
    try {
      const mod = await import('./you-model')
      const loaded = await raceTimeout(
        mod.loadEmbedder((pct) => {
          if (seq === embedSeq && !disposed) setHintNote(loadingText(pct))
        }),
        LOAD_TIMEOUT_MS,
      )
      // On timeout the load keeps going (it is cached), so the next try can use it.
      embedder = loaded === TIMED_OUT ? null : loaded
    } catch {
      embedder = null // offline, blocked or an old browser: keyword fallback below
    }
    if (seq !== embedSeq || disposed) return
    setHintNote(embedder ? 'embedding…' : 'model unavailable · approximate keyword match')
    const result = await computeYou(q, items, embedder)
    if (seq !== embedSeq || disposed || game) return
    embedding = false
    if (!result) {
      setHintNote('no keyword overlap · try other words')
      status.textContent = 'The model could not load, and no keywords overlap. Try other words.'
      return
    }
    placeYou(result)
  }

  function placeYou(result: YouResult): void {
    you = { result, pos: spreadPosition(result.position, spread) }
    // Infrared belongs to one thing at a time: drop the search highlight the sentence triggered.
    search = EMPTY_SEARCH
    root.classList.remove('is-searching')
    result.nearest.forEach((nb, k) => {
      youScores[k].textContent = fmtScore(nb.score)
    })
    youScores.forEach((el, k) => {
      el.hidden = k >= result.nearest.length
    })
    youLines.forEach((l, k) => l.toggleAttribute('hidden', k >= result.nearest.length))
    youLayer.hidden = false
    youLast.fill(NaN)
    youScoreLast.fill(NaN)
    // Re-run the drop for a re-embed. Reduced motion: no animation at all, it just appears.
    youLayer.classList.remove('is-dropping')
    if (!reduced) {
      void youLayer.offsetWidth
      youLayer.classList.add('is-dropping')
    }
    measureYou()
    setCaption(result)
    setHintNote(result.approximate ? 'approximate · matched on keywords' : 'placed · edit and ↵ to re-embed')
    status.textContent = youStatus(result)
    if (view.kind === 'webgl') {
      vm.frameTo(view.localOf(you.pos))
      touch()
    }
    root.classList.add('has-you')
    dispatchVisit(window, EVENT_EMBED, embedDetail(result))
    applyState()
  }

  function removeYou(): void {
    embedSeq++
    embedding = false
    if (hintNote !== null) setHintNote(null)
    if (!you) return
    you = null
    youLayer.hidden = true
    youLayer.classList.remove('is-dropping')
    root.classList.remove('has-you')
    for (const r of youRects) {
      r.x = r.y = -1000
      r.w = r.h = 0
    }
    setCaption(null)
    status.textContent = 'Removed you from the figure.'
    dispatchVisit(window, EVENT_UNEMBED, {})
    applyState()
  }

  let youTagW = 0
  let youScoreSize = { w: 0, h: 0 }
  function measureYou(): void {
    youTagW = youTag.offsetWidth
    youScoreSize = { w: youScores[0].offsetWidth, h: youScores[0].offsetHeight }
  }

  const YOU_R = 8
  /** Every frame: project the dot, draw the threads to its nearest items and reserve their space for the labels. */
  function frameYou(): void {
    const shown = you !== null && !look
    if (youLayer.hidden === shown) youLayer.hidden = !shown
    if (!you || !shown) {
      for (const r of youRects) r.x = r.y = -1000
      return
    }
    view.projectPosition(you.pos, youScreen)
    const on = youScreen.depth >= -1 && youScreen.depth <= 1
    const L0 = youLast
    const dotRect = youRects[0]
    if (!on) {
      for (const r of youRects) r.x = r.y = -1000
      youDot.style.visibility = 'hidden'
      return
    }
    youDot.style.visibility = ''
    if (Math.abs(youScreen.x - L0[0]) > 0.05 || Math.abs(youScreen.y - L0[1]) > 0.05 || L0[0] !== L0[0]) {
      youDot.style.transform = `translate(${youScreen.x.toFixed(1)}px, ${youScreen.y.toFixed(1)}px)`
      L0[0] = youScreen.x
      L0[1] = youScreen.y
    }
    dotRect.x = youScreen.x - YOU_R - 3
    dotRect.y = youScreen.y - YOU_R - 3
    dotRect.w = YOU_R * 2 + 6 + youTagW + 6
    dotRect.h = YOU_R * 2 + 6
    const idx = you.result.indices
    for (let k = 0; k < TOP_K; k++) {
      const rect = youRects[k + 1]
      const nb = idx[k]
      const seg = nb === undefined ? null : connector(youScreen, screen[nb], YOU_R, styles.size[nb] / 2, 1, youSeg)
      const line = youLines[k]
      const o = 2 + k * 4
      if (!seg) {
        if (!Number.isNaN(L0[o])) {
          line.setAttribute('visibility', 'hidden')
          L0[o] = NaN
        }
        youScores[k].style.visibility = 'hidden'
        rect.x = rect.y = -1000
        rect.w = rect.h = 0
        continue
      }
      if (Number.isNaN(L0[o])) line.removeAttribute('visibility')
      if (Math.abs(seg.x1 - L0[o]) > 0.05 || Math.abs(seg.y1 - L0[o + 1]) > 0.05 || Math.abs(seg.x2 - L0[o + 2]) > 0.05 || Math.abs(seg.y2 - L0[o + 3]) > 0.05 || Number.isNaN(L0[o])) {
        line.setAttribute('x1', seg.x1.toFixed(1))
        line.setAttribute('y1', seg.y1.toFixed(1))
        line.setAttribute('x2', seg.x2.toFixed(1))
        line.setAttribute('y2', seg.y2.toFixed(1))
        L0[o] = seg.x1
        L0[o + 1] = seg.y1
        L0[o + 2] = seg.x2
        L0[o + 3] = seg.y2
      }
      // The score tag rides the middle of its thread, kept inside the plot.
      const w = youScoreSize.w
      const hh = youScoreSize.h
      rect.w = w
      rect.h = hh
      rect.x = Math.min(Math.max(0, (seg.x1 + seg.x2) / 2 - w / 2), Math.max(0, width - w))
      rect.y = Math.min(Math.max(0, (seg.y1 + seg.y2) / 2 - hh / 2), Math.max(0, height - hh))
      const sc = youScores[k]
      sc.style.visibility = ''
      const so = TOP_K * 4 + 2 + k * 2
      if (Math.abs(rect.x - youScoreLast[so]) > 0.05 || Math.abs(rect.y - youScoreLast[so + 1]) > 0.05 || Number.isNaN(youScoreLast[so])) {
        sc.style.transform = `translate(${rect.x.toFixed(1)}px, ${rect.y.toFixed(1)}px)`
        youScoreLast[so] = rect.x
        youScoreLast[so + 1] = rect.y
      }
    }
  }

  function onSearchKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (parseLaunch(input.value).play) {
        void startGame()
        return
      }
      const parsed = parseLaunch(input.value)
      if (!parsed.explicitOpen && embedOnEnter(parsed.query, search.ranked.length)) {
        void embedYou(parsed.query)
        return
      }
      const launch = launchTarget(search, items)
      if (launch?.kind === 'open') {
        if (search.best) visitFocus(search.best)
        openUrl(launch.url)
        status.textContent = `Opening ${urlHost(launch.url)} in a new tab.`
      } else if (launch?.kind === 'focus') {
        visitFocus(launch.id)
        frameTo(indexOf(launch.id))
      }
    } else if (e.key === 'Escape') {
      if (input.value || search.query) {
        e.preventDefault()
        input.value = ''
        runSearch('')
        vm.resetView()
        markDirty()
      } else {
        input.blur()
      }
    }
  }

  // ---------- Fly-through ----------
  /** Dim everything off the path; the current stop takes the single infrared dot. */
  function applyFlightStyles(fl: Flight): void {
    const cur = fl.path[fl.at]
    items.forEach((it, i) => {
      const here = i === cur
      if (!fl.path.includes(i)) styles.alpha[i] = DIM_ALPHA
      styles.hot[i] = here ? 1 : 0
      styles.fill[i] = it.kind === 'project' ? 1 : 0
      styles.size[i] = dotSize(it.kind, here, false)
    })
  }

  /** The camera at stop `i`: look at it, and (3D) turn the cloud to face it the short way round from `baseYaw`. */
  function stopPose(i: number, amount: number, baseYaw: number, out: CamPose): CamPose {
    const p = view.local(i)
    out.fx = p[0]
    out.fy = p[1]
    out.fz = p[2]
    out.amount = amount
    if (vm.is3D) {
      orbitToward(p, baseYaw, rotOut)
      out.yaw = rotOut.yaw
      out.pitch = rotOut.pitch
    } else {
      // The flat map keeps its (clamped) view; the camera just slides and moves in.
      out.yaw = cur.yaw
      out.pitch = cur.pitch
    }
    return out
  }

  function measureFlight(): void {
    if (flightEl.hidden) {
      flightRect.x = flightRect.y = -1000
      flightRect.w = flightRect.h = 0
      return
    }
    const pr = plot.getBoundingClientRect()
    const r = flightEl.getBoundingClientRect()
    flightRect.x = r.left - pr.left - plot.clientLeft
    flightRect.y = r.top - pr.top - plot.clientTop
    flightRect.w = r.width
    flightRect.h = r.height
  }

  function renderStop(): void {
    if (!flight) return
    const c = stopCaption(flight.stops[flight.at], flight.at, flight.stops.length)
    flightKicker.textContent = c.kicker
    flightTitle.textContent = c.title
    flightSummary.textContent = c.summary
    flightSim.textContent = c.similarity
    // aria-disabled (not disabled) keeps focus on the button at either end.
    flightPrev.setAttribute('aria-disabled', String(flight.at === 0))
    flightNext.setAttribute('aria-disabled', String(flight.at === flight.stops.length - 1))
    flightAuto.setAttribute('aria-pressed', String(flight.auto))
    flightAuto.textContent = flight.auto ? '❚❚ auto' : '▶ auto'
    status.textContent = stopStatus(c)
    measureFlight()
    applyState()
  }

  function startFlight(i: number): void {
    if (disposed || i < 0 || !canFly(view.kind === 'webgl', vm.busy)) return
    const path = buildPath(items, i)
    if (path.length < 2) return
    if (flight?.exiting) {
      // Still easing out of the last flight (e.g. a quick double click): drop it before starting over.
      flight = null
      view.setFlight(null)
    } else if (flight) exitFlight(true)
    panel.close()
    armed = -1
    cancelGrace()
    setHover(-1, 'api')
    removeSearchForFlight()
    vm.spin.yaw = vm.spin.pitch = 0
    const from = copyPose({ fx: 0, fy: 0, fz: 0, amount: 0, yaw: cur.yaw, pitch: cur.pitch }, allocPose())
    stopPose(path[0], 0, cur.yaw, from)
    from.yaw = cur.yaw
    from.pitch = cur.pitch
    const to = stopPose(path[0], 1, cur.yaw, allocPose())
    flight = { path, stops: pathStops(items, path), at: 0, leg: { from, to, t: 0, dur: reduced ? 0 : STOP_S, leaving: false }, auto: false, dwell: 0, exiting: false }
    copyPose(from, flightNow)
    flightEl.hidden = false
    root.classList.add('is-flying')
    document.addEventListener('keydown', onFlightKey)
    touch()
    visitFocus(items[i].id)
    renderStop()
    syncFlyButton()
    markDirty()
  }

  function removeSearchForFlight(): void {
    if (!input.value && !search.query) return
    input.value = ''
    hintNote = null
    runSearch('')
  }

  function goToStop(k: number): void {
    const f = flight
    if (!f || f.exiting || k === f.at) return
    const from = copyPose(flightNow, allocPose())
    const to = stopPose(f.path[k], 1, from.yaw, allocPose())
    f.at = k
    f.dwell = 0
    f.leg = { from, to, t: 0, dur: reduced ? 0 : STOP_S, leaving: false }
    touch()
    visitFocus(items[f.path[k]].id)
    renderStop()
    markDirty()
  }

  function stepFlight(dir: 1 | -1): void {
    if (!flight) return
    if ((dir < 0 && flight.at === 0) || (dir > 0 && flight.at === flight.stops.length - 1)) return
    goToStop(stepIndex(flight.at, dir, flight.stops.length))
  }

  /** Leave the fly-through: the dimming goes at once, the camera eases back (cut for reduced motion or `instant`). */
  function exitFlight(instant = false): void {
    const f = flight
    if (!f || f.exiting) return
    document.removeEventListener('keydown', onFlightKey)
    flightEl.hidden = true
    root.classList.remove('is-flying')
    measureFlight()
    queueMicrotask(syncFlyButton)
    if (instant || reduced || view.kind !== 'webgl') {
      flight = null
      view.setFlight(null)
    } else {
      f.exiting = true
      f.auto = false
      const from = copyPose(flightNow, allocPose())
      const to = copyPose(flightNow, allocPose())
      to.amount = 0
      f.leg = { from, to, t: 0, dur: STOP_S * 0.7, leaving: true }
    }
    applyState()
    markDirty()
  }

  /** Every frame while flying: advance the leg (or dwell and auto-advance) and aim the camera. */
  function tickFlight(dt: number): void {
    const f = flight
    if (!f) return
    const leg = f.leg
    if (leg) {
      leg.t += dt
      flightPose(leg.from, leg.to, leg.t, leg.dur, flightNow)
      if (legDone(leg.t, leg.dur)) {
        copyPose(leg.to, flightNow)
        f.leg = null
        if (leg.leaving) {
          flight = null
          view.setFlight(null)
          markDirty()
          return
        }
      }
    } else {
      // At a stop: keep looking at it (the layout may have changed), and count down to auto-advance.
      const p = view.local(f.path[f.at])
      flightNow.fx = p[0]
      flightNow.fy = p[1]
      flightNow.fz = p[2]
      f.dwell += dt
      if (shouldAdvance(f.auto, f.dwell, f.at, f.stops.length)) goToStop(f.at + 1)
      else if (f.auto && f.at === f.stops.length - 1) {
        f.auto = false
        renderStop()
      }
    }
    view.setFlight(flightNow)
    if (vm.is3D && !vm.anim) {
      cur.yaw = target.yaw = flightNow.yaw
      cur.pitch = target.pitch = flightNow.pitch
    }
  }

  function onFlightKey(e: KeyboardEvent): void {
    // Only while focus is in the figure or on the page body, so the rest of the page keeps its keys.
    if (!ownsFlightKey(e.target, document.body, root, [opts.flyButton])) return
    if (e.key === 'Escape') {
      e.preventDefault()
      exitFlight()
      status.textContent = 'Left the fly-through.'
      return
    }
    const typing = (e.target as Element | null)?.closest?.('input, textarea')
    if (typing) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      stepFlight(1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      stepFlight(-1)
    }
  }

  function onFlightClick(e: MouseEvent): void {
    const t = e.target as Element
    if (t.closest('.fig1__flight-btn') === flightPrev) stepFlight(-1)
    else if (t.closest('.fig1__flight-btn') === flightNext) stepFlight(1)
    else if (t.closest('.fig1__flight-btn') === flightAuto && flight) {
      flight.auto = !flight.auto
      flight.dwell = 0
      renderStop()
      markDirty()
    } else if (t.closest('.fig1__flight-btn') === flightExit) {
      exitFlight()
      status.textContent = 'Left the fly-through.'
      input.focus({ preventScroll: true })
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
    if (e.button !== 0 || searchRow.contains(e.target as Node) || card.contains(e.target as Node) || youRemove.contains(e.target as Node) || flightEl.contains(e.target as Node)) return
    vm.grab(e.timeStamp) // grabbing the cloud stops it
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: { yaw: target.yaw, pitch: target.pitch }, moved: false }
    touch()
  }

  function onPointerMove(e: PointerEvent): void {
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) > CLICK_SLOP_PX && view.kind === 'webgl') {
        drag.moved = true
        if (flight) exitFlight() // grabbing the cloud takes the controls back
        plot.setPointerCapture?.(e.pointerId)
        root.classList.add('is-dragging')
        if (hoverSource === 'pointer') setHover(-1, 'pointer')
      }
      if (drag.moved) {
        vm.dragTo(drag.start, dx, dy, e.timeStamp)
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
    vm.release(wasDrag, e.timeStamp)
    if (vm.spinning) markDirty()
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
      visitFocus(items[i].id)
      openUrl(url)
    }
  }

  function onPointerCancel(): void {
    drag = null
    vm.grab(0)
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
    if (t.closest('.fig1__card-fly')) {
      armed = -1
      startFlight(hovered)
    } else if (t.closest('.fig1__card-info, .fig1__card-details')) {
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
    const fly = t.closest<HTMLElement>('[data-fly]')
    if (fly && !game) {
      startFlight(Number(fly.dataset.fly))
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
    const state = { seen: nudgeDone, playing: vm.busy, hovered: nudgeHovered, visibleMs: nudgeVisibleMs }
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

  function onHintClick(e: MouseEvent): void {
    if ((e.target as Element).closest('.fig1__hint-embed')) void embedYou(input.value)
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
    measureAxes()
    reserved = boxes.map(rel)
    measureFlight()
    reservedAll = [...reserved, zRect, edgeXRect, edgeYRect, ...youRects, flightRect]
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
            if (visibleRatio === 0 && flight) exitFlight(true)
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
  hint.addEventListener('click', onHintClick)
  flightEl.addEventListener('click', onFlightClick)
  youRemove.addEventListener('click', removeYou)
  opts.flattenButton?.addEventListener('click', onFlattenClick)
  opts.flyButton?.addEventListener('click', onFlyClick)
  syncFlattenButton()
  flyButtons.forEach((b) => (b.hidden = view.kind !== 'webgl'))
  const fontsReady = document.fonts?.ready
  fontsReady?.then(() => {
    if (!disposed) {
      measureLabels()
      measureAxes()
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
    flyButtons.forEach((b) => (b.hidden = playing || view.kind !== 'webgl'))
  }

  function onGameKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && game) {
      e.preventDefault()
      exitGame()
    }
  }

  async function startGame(): Promise<void> {
    if (game || vm.gameLoading || disposed) return
    vm.beginGameLoad()
    // Playing once is the point of the nudge; it never shows (again) after that.
    markNudgeSeen()
    endNudge()
    status.textContent = 'Loading Nearest Neighbour…'
    syncFlattenButton()
    let mod: typeof import('../games/nn/game')
    try {
      mod = await import('../games/nn/game')
    } catch {
      vm.gameLoadFailed()
      syncFlattenButton()
      status.textContent = 'The game could not load. Try again in a moment.'
      return
    }
    if (disposed || game) {
      vm.gameLoadFailed()
      syncFlattenButton()
      return
    }
    panel.close()
    armed = -1
    cancelGrace()
    // The game plays on the flat 2D map (clean guesses, no hidden or foreshortened dots); leaving restores the depth.
    vm.gameStarted()
    touch()
    markDirty()
    exitFlight(true)
    embedSeq++ // a sentence still being embedded is dropped; the game plays on the plain map
    embedding = false
    hintNote = null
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
    vm.gameEnded()
    touch()
    syncFlattenButton()
    measure()
    status.textContent = 'Left Nearest Neighbour.'
    if (hadFocus) input.focus({ preventScroll: true })
  }

  function focusItem(id: string): void {
    exitGame()
    exitFlight(true)
    const i = indexOf(id)
    if (i < 0) return
    setHover(i, 'api')
    frameTo(i)
    visitFocus(id)
    status.textContent = showingText(items[i].title)
  }

  return {
    search(q: string): string[] {
      exitGame()
      exitFlight(true)
      input.value = q
      return runSearch(q)
    },
    focusItem,
    screenPoint(id: string): { x: number; y: number } | null {
      const i = indexOf(id)
      const p = i < 0 ? null : screen[i]
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.depth < -1 || p.depth > 1) return null
      const r = canvasLayer.getBoundingClientRect()
      return { x: r.left + p.x, y: r.top + p.y }
    },
    focusSearch(): void {
      input.focus({ preventScroll: true })
      input.select()
    },
    startGame,
    setFlat(flat: boolean): boolean {
      if (!vm.busy) setMode(!flat)
      return !vm.is3D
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
      hint.removeEventListener('click', onHintClick)
      flightEl.removeEventListener('click', onFlightClick)
      document.removeEventListener('keydown', onFlightKey)
      youRemove.removeEventListener('click', removeYou)
      embedSeq++
      if (you) setCaption(null)
      opts.flattenButton?.removeEventListener('click', onFlattenClick)
      opts.flyButton?.removeEventListener('click', onFlyClick)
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

