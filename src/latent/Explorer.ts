import * as THREE from 'three'
import gsap from 'gsap'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CAMERA, LATENT } from '../config'
import type { Engine } from '../core/Engine'
import type { EmbeddedData } from '../data/projects'
import type { ParticleSystem } from '../particles/ParticleSystem'
import type { ProjectPanel } from '../ui/panel'
import { damp } from '../utils/math'
import { autoRotateSpeedFor, fitDistance, lerpPose, poseFrom, type Pose, type Vec3 } from './camera'
import { clusterCentroids, type ClusterStyle } from './clusters'
import { pickNearest, projectToScreen, type ScreenPoint } from './pick'
import { rankProjects } from './search'

export interface ExplorerOptions {
  engine: Engine
  particles: ParticleSystem
  data: EmbeddedData
  styles: Map<number, ClusterStyle>
  panel: ProjectPanel
  /** Visually hidden list buttons by item index (keyboard access + focus return). */
  buttons: HTMLButtonElement[]
  reducedMotion: boolean
  /** Bounding radius of the cloud in world units. */
  radius: number
  /** Scrolls the page to the explorer (used by the `/` shortcut from elsewhere). */
  goToExplorer: () => void
}

export interface ExplorerFrame {
  /** Smoothed transition progress (0 hero .. 1 cloud). */
  p2: number
  /** Smoothed settle progress behind the About section. */
  p3: number
  /** The explorer scene is on screen and may take input. */
  active: boolean
}

type HoverSource = 'pointer' | 'anchor'

const HERO_POSE: Pose = { position: [0, 0, CAMERA.z], target: [0, 0, 0] }
const FLY_SECONDS = 1.4
const CLICK_SLOP_PX = 6

const smooth = (t: number) => t * t * (3 - 2 * t)

/**
 * Scene D: camera rig (hero -> orbit), OrbitControls, screen-space picking, hover label,
 * cluster labels, search and the project panel. Scene E dims the cloud and slows rotation.
 */
export class Explorer {
  readonly controls: OrbitControls
  private readonly o: ExplorerOptions
  private readonly camera: THREE.PerspectiveCamera
  private readonly canvas: HTMLCanvasElement
  private readonly world: Vec3[]
  private screen: ScreenPoint[]
  private readonly viewProj = new THREE.Matrix4()

  private emphasis: Float32Array
  private emphasisTarget: Float32Array
  private hovered = -1
  private hoverSource: HoverSource = 'pointer'
  private selected = -1
  private matches: Set<number> | null = null

  private anchor: Pose
  private controlled = false
  private active = false
  private interacting = false
  private lastInteraction = -Infinity
  private elapsed = 0
  private fitDist = 10
  private fly: gsap.core.Tween | null = null
  private viewOffset = { x: 0, y: 0 }

  private pointer = { x: 0, y: 0, inside: false, type: 'mouse' }
  private down: { x: number; y: number; t: number } | null = null
  private label: { el: HTMLElement; glyph: HTMLElement; name: HTMLElement; cluster: HTMLElement; x: number; y: number; shown: boolean }
  private clusterLabels: { el: HTMLElement; pos: Vec3 }[] = []
  private labelScreen: ScreenPoint = { x: 0, y: 0, depth: 0 }
  private labelsRoot: HTMLElement | null
  private search: HTMLInputElement | null
  private searchStatus: HTMLElement | null
  private cleanups: (() => void)[] = []

  constructor(options: ExplorerOptions) {
    this.o = options
    const { engine, data } = options
    this.camera = engine.camera
    this.canvas = engine.canvas
    const s = LATENT.cloudScale
    this.world = data.items.map((it) => [it.position[0] * s, it.position[1] * s, it.position[2] * s])
    this.screen = this.world.map(() => ({ x: NaN, y: NaN, depth: Infinity }))
    this.emphasis = new Float32Array(data.items.length).fill(1)
    this.emphasisTarget = new Float32Array(data.items.length).fill(1)

    // Controls: rotate only. Zoom is ctrl/pinch-wheel only (handled below) so the wheel
    // keeps scrolling the page; pan is off.
    this.controls = new OrbitControls(this.camera, this.canvas)
    this.controls.enabled = false
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enableZoom = false
    this.controls.enablePan = false
    this.controls.rotateSpeed = 0.6
    // Vertical swipes scroll the page on touch; horizontal swipes orbit.
    this.canvas.style.touchAction = 'pan-y'
    this.controls.addEventListener('start', this.handleControlStart)
    this.controls.addEventListener('end', this.handleControlEnd)

    this.anchor = poseFrom([0, 0, 0], LATENT.explorerDirection, 10)
    this.cleanups.push(engine.onResize((w, h) => this.handleResize(w, h)))

    const label = document.querySelector<HTMLElement>('[data-hover-label]')!
    this.label = {
      el: label,
      glyph: label.querySelector('[data-hover-glyph]')!,
      name: label.querySelector('[data-hover-name]')!,
      cluster: label.querySelector('[data-hover-cluster]')!,
      x: 0,
      y: 0,
      shown: false,
    }
    this.labelsRoot = document.querySelector('[data-cluster-labels]')
    this.buildClusterLabels()

    this.search = document.querySelector<HTMLInputElement>('#search-input')
    this.searchStatus = document.querySelector('[data-search-status]')
    if (this.search) {
      this.search.placeholder = `search ${data.items.length} vectors…`
      this.listen(this.search, 'input', this.handleSearchInput)
      this.listen(this.search, 'keydown', this.handleSearchKey as EventListener)
    }
    this.listen(window, 'keydown', this.handleGlobalKey as EventListener)
    this.listen(this.canvas, 'pointermove', this.handlePointerMove as EventListener)
    this.listen(this.canvas, 'pointerdown', this.handlePointerDown as EventListener)
    this.listen(this.canvas, 'pointerup', this.handlePointerUp as EventListener)
    this.listen(this.canvas, 'pointerleave', this.handlePointerLeave)
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false })
    this.cleanups.push(() => this.canvas.removeEventListener('wheel', this.handleWheel))

    options.panel.onClose(() => {
      this.selected = -1
      this.flyTo(this.overviewPose())
    })
  }

  /** Item index -> open the panel (used by the list buttons). */
  openItem(index: number, returnFocus: HTMLElement | null): void {
    const item = this.o.data.items[index]
    if (!item) return
    // Opened from the keyboard list elsewhere on the page: bring the explorer into view first.
    if (!this.active) this.o.goToExplorer()
    this.selected = index
    this.setHover(index, 'anchor')
    this.o.panel.open(item, this.o.styles.get(item.cluster), returnFocus ?? this.o.buttons[index] ?? null)
    this.flyTo(this.itemPose(index))
  }

  /** Keyboard focus on a list button highlights its point and anchors the label there. */
  focusItem(index: number | null): void {
    if (index === null) {
      if (this.hoverSource === 'anchor' && !this.o.panel.isOpen) this.setHover(-1, 'anchor')
      return
    }
    this.setHover(index, 'anchor')
  }

  update(delta: number, frame: ExplorerFrame): void {
    this.elapsed += delta
    const wasActive = this.active
    this.active = frame.active
    document.documentElement.classList.toggle('is-explorer', frame.active)
    if (wasActive && !frame.active) {
      this.setHover(-1, 'pointer')
      if (this.o.panel.isOpen) this.o.panel.close()
    }

    this.updateCamera(delta, frame)
    this.updateViewOffset(delta)
    this.camera.updateMatrixWorld()
    this.viewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    const w = this.o.engine.width
    const h = this.o.engine.height
    for (let i = 0; i < this.world.length; i++) {
      projectToScreen(this.world[i], this.viewProj.elements, w, h, this.screen[i])
    }

    this.updateEmphasis(delta)
    this.updateHoverLabel()
    this.updateClusterLabels(frame)
  }

  dispose(): void {
    this.fly?.kill()
    for (const c of this.cleanups) c()
    this.controls.removeEventListener('start', this.handleControlStart)
    this.controls.removeEventListener('end', this.handleControlEnd)
    this.controls.dispose()
    this.canvas.style.touchAction = ''
    this.camera.clearViewOffset()
    this.labelsRoot?.replaceChildren()
    document.documentElement.classList.remove('is-explorer')
  }

  // --- camera -------------------------------------------------------------------------

  private updateCamera(delta: number, frame: ExplorerFrame): void {
    const t = smooth(Math.min(Math.max(frame.p2, 0), 1))
    if (t < 0.999) {
      // Scene C (or earlier): the camera follows scroll from the hero pose to the last
      // explorer pose, so leaving and re-entering the explorer is continuous.
      if (this.controlled) {
        this.anchor = this.currentPose()
        this.controlled = false
        this.fly?.kill()
      }
      this.controls.enabled = false
      this.applyPose(lerpPose(HERO_POSE, this.anchor, t))
      return
    }
    if (!this.controlled) {
      this.applyPose(this.anchor)
      this.controls.target.set(...this.anchor.target)
      this.controlled = true
    }
    this.controls.enabled = frame.active
    const idle = this.elapsed - this.lastInteraction > LATENT.autoRotateResume
    this.controls.autoRotate = !this.o.reducedMotion && !this.interacting && idle && !this.o.panel.isOpen
    // Slower behind the About section (design.md: the cloud settles).
    this.controls.autoRotateSpeed = autoRotateSpeedFor(LATENT.autoRotate * (1 - 0.6 * frame.p3))
    this.controls.update(delta)
  }

  private applyPose(p: Pose): void {
    this.camera.position.set(...p.position)
    this.camera.lookAt(...p.target)
  }

  private currentPose(): Pose {
    return {
      position: this.camera.position.toArray() as Vec3,
      target: this.controls.target.toArray() as Vec3,
    }
  }

  private overviewPose(): Pose {
    const off = this.camera.position.clone().sub(this.controls.target)
    return poseFrom([0, 0, 0], off.toArray() as Vec3, this.fitDist)
  }

  private itemPose(index: number): Pose {
    const off = this.camera.position.clone().sub(this.controls.target)
    const dist = Math.max(this.controls.minDistance, Math.min(off.length(), this.fitDist * 0.55))
    return poseFrom(this.world[index], off.toArray() as Vec3, dist)
  }

  private flyTo(to: Pose): void {
    if (!this.controlled) return
    this.fly?.kill()
    const from = this.currentPose()
    const set = (p: Pose) => {
      this.controls.target.set(...p.target)
      this.camera.position.set(...p.position)
    }
    if (this.o.reducedMotion) {
      set(to)
      return
    }
    const state = { t: 0 }
    this.fly = gsap.to(state, {
      t: 1,
      duration: FLY_SECONDS,
      ease: 'expo.out',
      onUpdate: () => set(lerpPose(from, to, state.t)),
    })
  }

  /** Shift the projection so the selected point stays clear of the panel. */
  private updateViewOffset(delta: number): void {
    const cover = this.o.panel.coverage
    const tx = cover.x / 2
    const ty = cover.y / 2
    const lambda = this.o.reducedMotion ? 1000 : 8
    this.viewOffset.x = damp(this.viewOffset.x, tx, lambda, delta)
    this.viewOffset.y = damp(this.viewOffset.y, ty, lambda, delta)
    const w = this.o.engine.width
    const h = this.o.engine.height
    if (Math.abs(this.viewOffset.x) < 0.5 && Math.abs(this.viewOffset.y) < 0.5) {
      if (this.camera.view?.enabled) this.camera.clearViewOffset()
      return
    }
    this.camera.setViewOffset(w, h, this.viewOffset.x, this.viewOffset.y, w, h)
  }

  private handleResize(w: number, h: number): void {
    const fov = this.camera.fov
    this.fitDist = fitDistance(this.o.radius, fov, w / h, LATENT.fitMargin)
    this.controls.minDistance = Math.max(1.5, this.o.radius * 0.25)
    this.controls.maxDistance = Math.min(this.fitDist * 1.5, LATENT.starInner * 0.85)
    // Keep the user's orbit direction, but re-fit the distance to the new aspect.
    const off = this.controlled ? this.currentPose() : this.anchor
    const dir: Vec3 = [
      off.position[0] - off.target[0],
      off.position[1] - off.target[1],
      off.position[2] - off.target[2],
    ]
    const pose = poseFrom(off.target, dir, this.fitDist)
    if (this.controlled) {
      this.camera.position.set(...pose.position)
    } else {
      this.anchor = pose
    }
  }

  private handleControlStart = (): void => {
    this.interacting = true
    this.fly?.kill()
    this.lastInteraction = this.elapsed
  }

  private handleControlEnd = (): void => {
    this.interacting = false
    this.lastInteraction = this.elapsed
  }

  private handleWheel = (e: WheelEvent): void => {
    // Plain wheel scrolls the page. Ctrl/cmd + wheel (and trackpad pinch) zooms.
    if (!this.active || !this.controlled || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    this.fly?.kill()
    const off = this.camera.position.clone().sub(this.controls.target)
    const dist = THREE.MathUtils.clamp(
      off.length() * Math.exp(e.deltaY * 0.01),
      this.controls.minDistance,
      this.controls.maxDistance,
    )
    off.setLength(dist)
    this.camera.position.copy(this.controls.target).add(off)
    this.lastInteraction = this.elapsed
  }

  // --- picking + hover ------------------------------------------------------------------

  private pick(x: number, y: number, touch: boolean): number {
    return pickNearest(this.screen, x, y, touch ? LATENT.pickRadiusTouch : LATENT.pickRadius)
  }

  private handlePointerMove = (e: PointerEvent): void => {
    this.pointer = { x: e.clientX, y: e.clientY, inside: true, type: e.pointerType }
    if (!this.active || e.pointerType !== 'mouse' || this.interacting) return
    const i = this.pick(e.clientX, e.clientY, false)
    if (i >= 0 || this.hoverSource === 'pointer') this.setHover(i, 'pointer')
    this.canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() }
  }

  private handlePointerUp = (e: PointerEvent): void => {
    const d = this.down
    this.down = null
    if (!this.active || !d) return
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_SLOP_PX || performance.now() - d.t > 600) return
    const touch = e.pointerType !== 'mouse'
    const i = this.pick(e.clientX, e.clientY, touch)
    if (i < 0) {
      this.setHover(-1, 'anchor')
      if (this.o.panel.isOpen) this.o.panel.close()
      return
    }
    // Touch: first tap shows the label, a second tap on the same point opens it.
    if (touch && !(this.hovered === i && this.hoverSource === 'anchor')) {
      this.setHover(i, 'anchor')
      return
    }
    this.openItem(i, null)
  }

  private handlePointerLeave = (): void => {
    this.pointer.inside = false
    if (this.hoverSource === 'pointer') this.setHover(-1, 'pointer')
  }

  private setHover(index: number, source: HoverSource): void {
    this.hovered = index
    this.hoverSource = source
    const { el, glyph, name, cluster } = this.label
    if (index < 0) {
      el.classList.remove('is-visible')
      this.label.shown = false
      return
    }
    const item = this.o.data.items[index]
    const style = this.o.styles.get(item.cluster)
    glyph.textContent = style?.glyph ?? '•'
    glyph.style.color = style?.color ?? ''
    name.textContent = item.title
    cluster.textContent = style?.name ?? ''
    el.style.setProperty('--cluster', style?.color ?? 'var(--line)')
    el.classList.toggle('is-anchored', source === 'anchor')
    if (!this.label.shown) {
      // Start at the target position, no lerp from the last spot.
      const p = this.labelTarget()
      if (p) {
        this.label.x = p.x
        this.label.y = p.y
      }
    }
    el.classList.add('is-visible')
    this.label.shown = true
  }

  private labelTarget(): { x: number; y: number } | null {
    if (this.hovered < 0) return null
    if (this.hoverSource === 'pointer') return { x: this.pointer.x + 8, y: this.pointer.y + 8 }
    const s = this.screen[this.hovered]
    if (!Number.isFinite(s.x)) return null
    return { x: s.x + 12, y: s.y + 12 }
  }

  private updateHoverLabel(): void {
    if (!this.label.shown) return
    const p = this.labelTarget()
    if (!p) return
    const k = this.o.reducedMotion ? 1 : 0.2
    this.label.x += (p.x - this.label.x) * k
    this.label.y += (p.y - this.label.y) * k
    // Keep the label on screen.
    const rect = this.label.el.getBoundingClientRect()
    const x = Math.min(this.label.x, this.o.engine.width - rect.width - 8)
    const y = Math.min(this.label.y, this.o.engine.height - rect.height - 8)
    this.label.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
  }

  private updateEmphasis(delta: number): void {
    const n = this.emphasis.length
    const focus = this.selected >= 0 ? this.selected : this.hovered
    for (let i = 0; i < n; i++) {
      let v = 1
      if (this.matches) v = this.matches.has(i) ? 1.5 : 0.08
      if (focus >= 0) v = i === focus ? 2 : Math.min(v, 0.4)
      this.emphasisTarget[i] = v
    }
    const lambda = this.o.reducedMotion ? 1000 : 14 // ~150ms
    let changed = false
    for (let i = 0; i < n; i++) {
      const next = damp(this.emphasis[i], this.emphasisTarget[i], lambda, delta)
      const snapped = Math.abs(next - this.emphasisTarget[i]) < 0.005 ? this.emphasisTarget[i] : next
      if (snapped !== this.emphasis[i]) {
        this.emphasis[i] = snapped
        changed = true
      }
    }
    if (changed) this.o.particles.setItemEmphasis(this.emphasis)
  }

  // --- cluster labels -----------------------------------------------------------------

  private buildClusterLabels(): void {
    if (!this.labelsRoot) return
    const centroids = clusterCentroids(this.o.data.items, LATENT.cloudScale)
    this.labelsRoot.replaceChildren()
    for (const cluster of this.o.data.clusters) {
      const pos = centroids.get(cluster.id)
      const style = this.o.styles.get(cluster.id)
      if (!pos) continue
      const el = document.createElement('span')
      el.className = 'cluster-label'
      el.textContent = `${style?.glyph ?? '•'} ${cluster.name}`
      el.style.color = style?.color ?? ''
      this.labelsRoot.append(el)
      this.clusterLabels.push({ el, pos })
    }
  }

  private updateClusterLabels(frame: ExplorerFrame): void {
    if (!this.labelsRoot) return
    const visible = frame.p2 > 0.97 && frame.p3 < 0.5 && this.matches === null
    this.labelsRoot.classList.toggle('is-visible', visible)
    if (!visible) return
    const w = this.o.engine.width
    const h = this.o.engine.height
    for (const { el, pos } of this.clusterLabels) {
      const s = projectToScreen(pos, this.viewProj.elements, w, h, this.labelScreen)
      const on = Number.isFinite(s.x) && s.depth <= 1
      el.style.opacity = on ? '' : '0'
      if (on) el.style.transform = `translate3d(${s.x.toFixed(1)}px, ${(s.y - 28).toFixed(1)}px, 0) translateX(-50%)`
    }
  }

  // --- search -------------------------------------------------------------------------

  private handleSearchInput = (): void => {
    const q = this.search?.value.trim() ?? ''
    if (!q) {
      this.matches = null
      this.setStatus('')
      return
    }
    const results = rankProjects(q, this.o.data.items)
    const ids = new Map(this.o.data.items.map((it, i) => [it.id, i]))
    this.matches = new Set(results.map((r) => ids.get(r.id)!))
    const titles = results.slice(0, 5).map((r) => this.o.data.items[ids.get(r.id)!].title)
    this.setStatus(
      results.length === 0
        ? `No matches for ${q}.`
        : `${results.length} match${results.length === 1 ? '' : 'es'}: ${titles.join(', ')}${results.length > 5 ? '…' : ''}. Press Enter to fly to ${titles[0]}.`,
    )
  }

  private handleSearchKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') {
      e.preventDefault()
      const q = this.search?.value.trim() ?? ''
      const best = q ? rankProjects(q, this.o.data.items)[0] : undefined
      if (!best) return
      const index = this.o.data.items.findIndex((it) => it.id === best.id)
      this.setHover(index, 'anchor')
      this.flyTo(this.itemPose(index))
    } else if (e.key === 'Escape' && !this.o.panel.isOpen) {
      if (this.search && this.search.value) {
        e.preventDefault()
        this.search.value = ''
        this.handleSearchInput()
        this.setHover(-1, 'anchor')
        this.flyTo(this.overviewPose())
      } else {
        this.search?.blur()
      }
    }
  }

  private handleGlobalKey = (e: KeyboardEvent): void => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
    const t = e.target as HTMLElement | null
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    e.preventDefault()
    if (!this.active) this.o.goToExplorer()
    this.search?.focus({ preventScroll: true })
  }

  private setStatus(text: string): void {
    if (this.searchStatus) this.searchStatus.textContent = text
  }

  private listen(target: EventTarget, type: string, fn: EventListener): void {
    target.addEventListener(type, fn)
    this.cleanups.push(() => target.removeEventListener(type, fn))
  }
}
