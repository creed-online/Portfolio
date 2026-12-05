import * as THREE from 'three'
import { CAMERA, COLORS, MAX_PIXEL_RATIO } from '../config'

export type FrameCallback = (delta: number, elapsed: number) => void
export type ResizeCallback = (width: number, height: number) => void
export type RenderFn = (delta: number) => void

export interface EngineOptions {
  /** Element the canvas is prepended to. Default: document.body. */
  container?: HTMLElement
  antialias?: boolean
}

/** Largest delta we pass on, so a backgrounded tab doesn't jump the simulation. */
const MAX_DELTA = 0.1

export function cappedPixelRatio(devicePixelRatio: number, max = MAX_PIXEL_RATIO): number {
  return Math.min(Math.max(devicePixelRatio || 1, 1), max)
}

/** Visible width and height of the plane at `distance` in front of a perspective camera. */
export function viewSizeAtDistance(
  fovDeg: number,
  aspect: number,
  distance: number,
): { width: number; height: number } {
  const height = 2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2) * distance
  return { width: height * aspect, height }
}

/**
 * Renderer + camera + scene on a fixed full-screen canvas behind the page.
 * Later tasks hook in with add(), onFrame(), onResize() and setRenderFn() (e.g. bloom).
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly canvas: HTMLCanvasElement

  private frameCallbacks = new Set<FrameCallback>()
  private resizeCallbacks = new Set<ResizeCallback>()
  private renderFn: RenderFn | null = null
  private lastTime = -1
  private elapsedTime = 0
  private running = false
  private maxPixelRatio = MAX_PIXEL_RATIO

  constructor(options: EngineOptions = {}) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: options.antialias ?? false,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(COLORS.background, 1)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.canvas = this.renderer.domElement
    this.canvas.classList.add('webgl')
    this.canvas.setAttribute('aria-hidden', 'true')
    ;(options.container ?? document.body).prepend(this.canvas)

    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
    this.camera.position.set(0, 0, CAMERA.z)
    this.scene.add(this.camera)

    window.addEventListener('resize', this.handleResize)
    this.handleResize()
  }

  get width(): number {
    return window.innerWidth
  }

  get height(): number {
    return window.innerHeight
  }

  get pixelRatio(): number {
    return this.renderer.getPixelRatio()
  }

  get elapsed(): number {
    return this.elapsedTime
  }

  /** Visible world size at z = 0 for the current camera. */
  get viewSize(): { width: number; height: number } {
    return viewSizeAtDistance(this.camera.fov, this.camera.aspect, this.camera.position.z)
  }

  add(...objects: THREE.Object3D[]): void {
    this.scene.add(...objects)
  }

  remove(...objects: THREE.Object3D[]): void {
    this.scene.remove(...objects)
  }

  /** Register a per-frame callback (runs before rendering). Returns an unsubscribe fn. */
  onFrame(cb: FrameCallback): () => void {
    this.frameCallbacks.add(cb)
    return () => this.frameCallbacks.delete(cb)
  }

  /** Register a resize callback; it is also called once immediately. Returns an unsubscribe fn. */
  onResize(cb: ResizeCallback): () => void {
    this.resizeCallbacks.add(cb)
    cb(this.width, this.height)
    return () => this.resizeCallbacks.delete(cb)
  }

  /** Lower (or restore) the pixel-ratio cap, e.g. for adaptive quality. Triggers a resize. */
  setMaxPixelRatio(max: number): void {
    this.maxPixelRatio = Math.max(1, max)
    this.handleResize()
  }

  /** Replace the default `renderer.render(scene, camera)`, e.g. with a composer. Null restores it. */
  setRenderFn(fn: RenderFn | null): void {
    this.renderFn = fn
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.lastTime = -1
    this.renderer.setAnimationLoop(this.tick)
  }

  stop(): void {
    this.running = false
    this.renderer.setAnimationLoop(null)
  }

  /** Render a single frame (used when the loop is stopped, e.g. reduced motion). */
  renderOnce(): void {
    this.render(0)
  }

  dispose(): void {
    this.stop()
    window.removeEventListener('resize', this.handleResize)
    this.frameCallbacks.clear()
    this.resizeCallbacks.clear()
    this.renderFn = null
    this.scene.clear()
    this.renderer.dispose()
    this.canvas.remove()
  }

  private tick = (time: number): void => {
    const delta = this.lastTime < 0 ? 0 : Math.min((time - this.lastTime) / 1000, MAX_DELTA)
    this.lastTime = time
    this.elapsedTime += delta
    for (const cb of this.frameCallbacks) cb(delta, this.elapsedTime)
    this.render(delta)
  }

  private render(delta: number): void {
    if (this.renderFn) this.renderFn(delta)
    else this.renderer.render(this.scene, this.camera)
  }

  private handleResize = (): void => {
    const w = this.width
    const h = this.height
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(cappedPixelRatio(window.devicePixelRatio, this.maxPixelRatio))
    this.renderer.setSize(w, h, false)
    for (const cb of this.resizeCallbacks) cb(w, h)
  }
}
