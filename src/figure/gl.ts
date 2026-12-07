import * as THREE from 'three'
import type { EmbeddedProject } from '../data/projects'
import { projectToScreen, type ScreenPoint } from '../latent/pick'
import { depthFade, depthNorm, FAR_ALPHA, FAR_SCALE, type EdgeAnchor } from './orbit'
import { fitDistanceFactor, MARGINS, worldFit, type WorldFit } from './fit'
import type { Rotation } from './rotation'
import { HOT_RING_PX, INFRARED, INK, PAPER, RING_WIDTH_PX, type PointStyles } from './styles'
import { FLIGHT_ZOOM } from './flight'
import type { FigureView } from './view'

export const FOV_DEG = 25
/** Depth of the cloud relative to the in-plane scale: less than 1 keeps perspective gentle and the dolly small. */
const DEPTH_SPAN = 0.7
const inView = (p: ScreenPoint) => p.depth >= -1 && p.depth <= 1
const BOX_OPACITY = 0.16
const AXES_OPACITY = 0.4
/** Corner pairs (index = ix + 2 iy + 4 iz): the 12 edges of the box, then the 3 axes from corner 0. */
const BOX_EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
]
const AXIS_EDGES: readonly (readonly [number, number])[] = [[0, 1], [0, 2], [0, 4]]
const DISTANCE = 10

const vertexShader = /* glsl */ `
attribute float aFill;
attribute float aHot;
attribute float aSize;
attribute float aAlpha;
uniform float uPixelRatio;
uniform float uNear;
uniform float uFar;
uniform float uAmount;
varying float vFill;
varying float vHot;
varying float vAlpha;
varying float vSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // Depth cue (mirrors depthFade in orbit.ts): far dots shrink and fade. The hot match and the hovered dot are exempt.
  float range = uFar - uNear;
  float t = range > 1e-6 ? clamp((-mv.z - uNear) / range, 0.0, 1.0) : 0.0;
  float k = (aHot > 0.5 || aFill > 1.5) ? 0.0 : t * uAmount;
  float size = aSize * (1.0 - (1.0 - ${FAR_SCALE.toFixed(3)}) * k);
  gl_PointSize = size * uPixelRatio;
  vFill = aFill;
  vHot = aHot;
  vAlpha = aAlpha * (1.0 - (1.0 - ${FAR_ALPHA.toFixed(3)}) * k);
  vSize = size;
}
`

// Sizes are in CSS px: gl_PointCoord spans the sprite, vSize is its CSS diameter.
const fragmentShader = /* glsl */ `
precision highp float;
uniform vec3 uInk;
uniform vec3 uPaper;
uniform vec3 uHot;
uniform float uRing;
uniform float uHotRing;
varying float vFill;
varying float vHot;
varying float vAlpha;
varying float vSize;
float disc(float d, float r) { return 1.0 - smoothstep(r - 0.5, r + 0.5, d); }
void main() {
  float d = length(gl_PointCoord - 0.5) * vSize;
  float outer = vSize * 0.5 - 0.5;
  vec3 col = uInk;
  if (vHot > 0.5) {
    // Infrared core with a 2px ink border, a paper ring, then a 2px ink outer ring.
    float k = vSize / (22.0 + 2.0 * uHotRing);
    col = mix(col, uPaper, disc(d, outer - 2.0 * k));
    col = mix(col, uInk, disc(d, 11.0 * k));
    col = mix(col, uHot, disc(d, 9.0 * k));
  } else if (vFill < 0.5) {
    col = mix(col, uPaper, disc(d, outer - uRing));
  } else if (vFill > 1.5) {
    // Hovered project: infrared fill.
    col = uHot;
  }
  float a = disc(d, outer) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}
`

function rgb(hex: string): THREE.Vector3 {
  const n = parseInt(hex.slice(1), 16)
  // Raw sRGB values on purpose: the shader writes them straight to the (sRGB) canvas.
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** Try to get a WebGL2 context on `canvas`; null when unavailable. Never throws. */
export function webgl2(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true })
  } catch {
    return null
  }
}

/**
 * three.js view: one THREE.Points with a custom shader, a low-fov perspective camera,
 * transparent clear so the paper and grid show through.
 */
export class GLView implements FigureView {
  readonly kind = 'webgl' as const
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.1, 100)
  private readonly group = new THREE.Group()
  private readonly geometry = new THREE.BufferGeometry()
  private readonly material: THREE.ShaderMaterial
  private readonly points: THREE.Points
  private readonly positions: Float32Array
  private readonly index: Uint16Array
  private readonly depth: Float32Array
  private readonly hot: Float32Array
  private readonly attrs: { fill: THREE.BufferAttribute; hot: THREE.BufferAttribute; size: THREE.BufferAttribute; alpha: THREE.BufferAttribute }
  private readonly locals: number[][]
  private readonly clusterLocals: number[][]
  private readonly mvp = new THREE.Matrix4()
  private readonly world: Float32Array
  private readonly boxMaterial: THREE.LineBasicMaterial
  private readonly axesMaterial: THREE.LineBasicMaterial
  private readonly boxGeometry = new THREE.BufferGeometry()
  private readonly axesGeometry = new THREE.BufferGeometry()
  /** Box corners (group-local), x fastest: index = ix + 2 iy + 4 iz. */
  private readonly corners: number[][] = Array.from({ length: 8 }, () => [0, 0, 0])
  private readonly zEnd = [0, 0, 0]
  private readonly boxMid = [0, 0, 0]
  private readonly fx = { scale: 1, alpha: 1 }
  private depthAmount = 1
  private readonly flightCam = { on: false, fx: 0, fy: 0, fz: 0, amount: 0 }
  private readonly zScreen: ScreenPoint = { x: 0, y: 0, depth: 0 }
  readonly fade: Float32Array
  readonly clusterFade: Float32Array
  readonly scale: Float32Array
  readonly zAxis = { x: NaN, y: NaN }
  readonly edges = { x: { x: NaN, y: NaN, dx: NaN, dy: NaN, ox: NaN, oy: NaN }, y: { x: NaN, y: NaN, dx: NaN, dy: NaN, ox: NaN, oy: NaN } }
  private readonly sA: ScreenPoint = { x: 0, y: 0, depth: 0 }
  private readonly sB: ScreenPoint = { x: 0, y: 0, depth: 0 }
  private readonly sC: ScreenPoint = { x: 0, y: 0, depth: 0 }
  private fit: WorldFit = { sx: 1, sy: 1, sz: 1, ox: 0, oy: 0 }
  private readonly items: readonly EmbeddedProject[]
  private readonly clusterAnchors: readonly (readonly number[])[]
  private width = 1
  private height = 1

  constructor(
    canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
    items: readonly EmbeddedProject[],
    clusterAnchors: readonly (readonly number[])[],
  ) {
    this.items = items
    this.clusterAnchors = clusterAnchors
    this.renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: false })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

    const n = items.length
    this.positions = new Float32Array(n * 3)
    this.locals = items.map(() => [0, 0, 0])
    this.clusterLocals = clusterAnchors.map(() => [0, 0, 0])
    this.index = new Uint16Array(n)
    // Items first, then the 8 corners of the axis box, so the dolly keeps the frame inside the plot too.
    this.world = new Float32Array((n + 8) * 3)
    this.fade = new Float32Array(n).fill(1)
    this.scale = new Float32Array(n).fill(1)
    this.clusterFade = new Float32Array(clusterAnchors.length).fill(1)
    this.depth = new Float32Array(n)
    this.hot = new Float32Array(n)
    for (let i = 0; i < n; i++) this.index[i] = i

    const attr = (size: number) => new THREE.BufferAttribute(new Float32Array(n * size), size)
    this.attrs = { fill: attr(1), hot: attr(1), size: attr(1), alpha: attr(1) }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3))
    this.geometry.setAttribute('aFill', this.attrs.fill)
    this.geometry.setAttribute('aHot', this.attrs.hot)
    this.geometry.setAttribute('aSize', this.attrs.size)
    this.geometry.setAttribute('aAlpha', this.attrs.alpha)
    this.geometry.setIndex(new THREE.BufferAttribute(this.index, 1))

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uInk: { value: rgb(INK) },
        uPaper: { value: rgb(PAPER) },
        uHot: { value: rgb(INFRARED) },
        uRing: { value: RING_WIDTH_PX },
        uHotRing: { value: HOT_RING_PX },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uNear: { value: 0 },
        uFar: { value: 0 },
        uAmount: { value: 1 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    // Faint 3D frame (the cloud's bounding box) plus the three axes from its origin corner.
    const ink = new THREE.Color(INK)
    this.boxMaterial = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: BOX_OPACITY, depthTest: false, depthWrite: false })
    this.axesMaterial = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: AXES_OPACITY, depthTest: false, depthWrite: false })
    this.boxGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOX_EDGES.length * 6), 3))
    this.axesGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(AXIS_EDGES.length * 6), 3))
    const boxLines = new THREE.LineSegments(this.boxGeometry, this.boxMaterial)
    const axisLines = new THREE.LineSegments(this.axesGeometry, this.axesMaterial)
    boxLines.frustumCulled = axisLines.frustumCulled = false
    boxLines.renderOrder = -2
    axisLines.renderOrder = -1
    this.group.add(boxLines, axisLines)
    this.group.add(this.points)
    this.scene.add(this.group)
    this.camera.position.set(0, 0, DISTANCE)
    this.camera.lookAt(0, 0, 0)
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.renderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    const fit = worldFit(this.camera.aspect, FOV_DEG, DISTANCE, MARGINS)
    this.fit = fit
    this.group.position.set(fit.ox, fit.oy, 0)
    this.items.forEach((it, i) => {
      const l = this.locals[i]
      l[0] = it.position[0] * fit.sx
      l[1] = it.position[1] * fit.sy
      l[2] = it.position[2] * fit.sz * DEPTH_SPAN
      this.positions.set(l, i * 3)
    })
    this.clusterAnchors.forEach((p, k) => {
      const l = this.clusterLocals[k]
      l[0] = p[0] * fit.sx
      l[1] = p[1] * fit.sy
      l[2] = p[2] * fit.sz * DEPTH_SPAN
    })
    this.geometry.attributes.position.needsUpdate = true
    this.buildBox()
  }

  /** Bounding box of the scaled cloud, padded a little, as line segments in group-local space. */
  private buildBox(): void {
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    for (const l of this.locals) {
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], l[a])
        hi[a] = Math.max(hi[a], l[a])
      }
    }
    if (!Number.isFinite(lo[0])) return
    for (let a = 0; a < 3; a++) {
      // Pad by 4% of the span, but never leave a flat axis (z) with no depth at all.
      const pad = Math.max((hi[a] - lo[a]) * 0.04, a === 2 ? this.fit.sz * 0.15 : 0)
      lo[a] -= pad
      hi[a] += pad
    }
    for (let a = 0; a < 3; a++) this.boxMid[a] = (lo[a] + hi[a]) / 2
    for (let c = 0; c < 8; c++) {
      const k = this.corners[c]
      k[0] = c & 1 ? hi[0] : lo[0]
      k[1] = c & 2 ? hi[1] : lo[1]
      k[2] = c & 4 ? hi[2] : lo[2]
    }
    const write = (geo: THREE.BufferGeometry, edges: readonly (readonly [number, number])[]) => {
      const arr = geo.attributes.position.array as Float32Array
      edges.forEach(([a, b], e) => {
        arr.set(this.corners[a], e * 6)
        arr.set(this.corners[b], e * 6 + 3)
      })
      geo.attributes.position.needsUpdate = true
    }
    write(this.boxGeometry, BOX_EDGES)
    write(this.axesGeometry, AXIS_EDGES)
    // The UMAP-3 label rides the middle of the bottom-right edge that runs along z.
    const a = this.corners[1]
    const b = this.corners[5]
    this.zEnd[0] = a[0]
    this.zEnd[1] = a[1]
    this.zEnd[2] = (a[2] + b[2]) / 2
  }

  /** Project a box edge (a to b, towards +axis): midpoint, direction and the way out from the box centre. */
  private edge(a: number[], b: number[], e: ArrayLike<number>, out: EdgeAnchor): void {
    projectToScreen(a, e, this.width, this.height, this.sA)
    projectToScreen(b, e, this.width, this.height, this.sB)
    const ok = inView(this.sA) && inView(this.sB) && inView(this.sC)
    out.x = ok ? (this.sA.x + this.sB.x) / 2 : NaN
    out.y = (this.sA.y + this.sB.y) / 2
    out.dx = this.sB.x - this.sA.x
    out.dy = this.sB.y - this.sA.y
    out.ox = out.x - this.sC.x
    out.oy = out.y - this.sC.y
  }

  setDepth(amount: number): void {
    this.depthAmount = Math.min(1, Math.max(0, amount))
    // z is squashed before the rotation (group scale), so flat means a true 2D map seen at any angle.
    this.group.scale.z = Math.max(this.depthAmount, 1e-4)
    this.boxMaterial.opacity = BOX_OPACITY * this.depthAmount
    this.axesMaterial.opacity = AXES_OPACITY * this.depthAmount
    this.material.uniforms.uAmount.value = this.depthAmount
  }

  setFlight(f: { fx: number; fy: number; fz: number; amount: number } | null): void {
    const c = this.flightCam
    c.on = f !== null
    if (f) {
      c.fx = f.fx
      c.fy = f.fy
      c.fz = f.fz
      c.amount = f.amount
    }
  }

  setStyles(s: PointStyles): void {
    ;(this.attrs.fill.array as Float32Array).set(s.fill)
    ;(this.attrs.hot.array as Float32Array).set(s.hot)
    ;(this.attrs.size.array as Float32Array).set(s.size)
    ;(this.attrs.alpha.array as Float32Array).set(s.alpha)
    this.hot.set(s.hot)
    for (const a of Object.values(this.attrs)) a.needsUpdate = true
  }

  local(i: number): readonly number[] {
    return this.locals[i]
  }

  private readonly tmp = [0, 0, 0]

  private toLocal(p: readonly number[], out: number[]): number[] {
    out[0] = p[0] * this.fit.sx
    out[1] = p[1] * this.fit.sy
    out[2] = (p[2] ?? 0) * this.fit.sz * DEPTH_SPAN
    return out
  }

  localOf(position: readonly number[]): readonly number[] {
    return this.toLocal(position, [0, 0, 0])
  }

  projectPosition(position: readonly number[], out: ScreenPoint): void {
    projectToScreen(this.toLocal(position, this.tmp), this.mvp.elements, this.width, this.height, out)
  }

  frame(rotation: Rotation, items: ScreenPoint[], clusters: ScreenPoint[]): void {
    this.group.rotation.set(rotation.pitch, rotation.yaw, 0)
    this.group.updateMatrixWorld()
    // Dolly back just enough that the rotated cloud stays inside the axes.
    const m = this.group.matrixWorld.elements
    for (let i = 0; i < this.locals.length; i++) {
      const l = this.locals[i]
      const x = l[0]
      const y = l[1]
      const z = l[2]
      this.world[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]
      this.world[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
      this.world[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
    }
    // The box corners always count towards the fit, pulled in to the box centre as the view flattens,
    // so the zoom changes smoothly with depth (no jump at either end of a flatten).
    const k = this.depthAmount
    const mid = this.boxMid
    for (let c = 0; c < 8; c++) {
      const l = this.corners[c]
      const o = (this.locals.length + c) * 3
      const x = mid[0] + (l[0] - mid[0]) * k
      const y = mid[1] + (l[1] - mid[1]) * k
      const z = mid[2] + (l[2] - mid[2]) * k
      this.world[o] = m[0] * x + m[4] * y + m[8] * z + m[12]
      this.world[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
      this.world[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
    }
    this.camera.position.z = DISTANCE * fitDistanceFactor(this.world, this.locals.length + 8, this.fit, DISTANCE)
    // Fly-through: slide the camera over the focus point and move in. The camera keeps looking straight
    // down -z, so the cloud's own rotation (set by the figure) is what turns it towards the stop.
    const fc = this.flightCam
    if (fc.on && fc.amount > 0) {
      const a = fc.amount
      this.camera.position.x = (m[0] * fc.fx + m[4] * fc.fy + m[8] * fc.fz + m[12]) * a
      this.camera.position.y = (m[1] * fc.fx + m[5] * fc.fy + m[9] * fc.fz + m[13]) * a
      this.camera.position.z /= 1 + (FLIGHT_ZOOM - 1) * a
    } else {
      this.camera.position.x = 0
      this.camera.position.y = 0
    }
    this.camera.updateMatrixWorld()
    this.mvp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).multiply(this.group.matrixWorld)
    const e = this.mvp.elements
    // Nearest and farthest view distance of the cloud: the range the depth cue is spread over.
    const camZ = this.camera.position.z
    let near = Infinity
    let far = -Infinity
    for (let i = 0; i < this.locals.length; i++) {
      const d = camZ - this.world[i * 3 + 2]
      if (d < near) near = d
      if (d > far) far = d
    }
    this.material.uniforms.uNear.value = near
    this.material.uniforms.uFar.value = far
    const fill = this.attrs.fill.array as Float32Array
    const fx = this.fx
    for (let i = 0; i < this.locals.length; i++) {
      depthFade(depthNorm(camZ - this.world[i * 3 + 2], near, far), this.depthAmount, fx)
      // Same exemption as the shader: the hot match and the hovered dot (fill 2) keep full size.
      const exempt = this.hot[i] > 0.5 || fill[i] > 1.5
      this.fade[i] = exempt ? 1 : fx.alpha
      this.scale[i] = exempt ? 1 : fx.scale
      projectToScreen(this.locals[i], e, this.width, this.height, items[i])
      // The hot match always draws last (on top).
      this.depth[i] = this.hot[i] > 0.5 ? -Infinity : items[i].depth
    }
    for (let k = 0; k < this.clusterLocals.length; k++) {
      projectToScreen(this.clusterLocals[k], e, this.width, this.height, clusters[k])
      const l = this.clusterLocals[k]
      const wz = m[2] * l[0] + m[6] * l[1] + m[10] * l[2] + m[14]
      this.clusterFade[k] = depthFade(depthNorm(camZ - wz, near, far), this.depthAmount, fx).alpha
    }
    projectToScreen(this.zEnd, e, this.width, this.height, this.zScreen)
    this.zAxis.x = this.zScreen.depth >= -1 && this.zScreen.depth <= 1 ? this.zScreen.x : NaN
    this.zAxis.y = this.zScreen.y
    projectToScreen(this.boxMid, e, this.width, this.height, this.sC)
    this.edge(this.corners[0], this.corners[1], e, this.edges.x)
    this.edge(this.corners[0], this.corners[2], e, this.edges.y)
    // Back-to-front insertion sort of the draw order (tiny n, no allocation).
    const idx = this.index
    const dep = this.depth
    for (let a = 1; a < idx.length; a++) {
      const v = idx[a]
      let b = a - 1
      while (b >= 0 && dep[idx[b]] < dep[v]) {
        idx[b + 1] = idx[b]
        b--
      }
      idx[b + 1] = v
    }
    this.geometry.index!.needsUpdate = true
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
    this.boxGeometry.dispose()
    this.axesGeometry.dispose()
    this.boxMaterial.dispose()
    this.axesMaterial.dispose()
    this.renderer.dispose()
  }
}
