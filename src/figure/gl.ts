import * as THREE from 'three'
import type { EmbeddedProject } from '../data/projects'
import { projectToScreen, type ScreenPoint } from '../latent/pick'
import { fitDistanceFactor, MARGINS, worldFit, type WorldFit } from './fit'
import type { Rotation } from './rotation'
import { HOT_RING_PX, INFRARED, INK, PAPER, RING_WIDTH_PX, type PointStyles } from './styles'
import type { FigureView } from './view'

export const FOV_DEG = 25
const DISTANCE = 10

const vertexShader = /* glsl */ `
attribute float aFill;
attribute float aHot;
attribute float aSize;
attribute float aAlpha;
uniform float uPixelRatio;
varying float vFill;
varying float vHot;
varying float vAlpha;
varying float vSize;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPixelRatio;
  vFill = aFill;
  vHot = aHot;
  vAlpha = aAlpha;
  vSize = aSize;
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
    this.world = new Float32Array(n * 3)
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
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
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
      l[2] = it.position[2] * fit.sz
      this.positions.set(l, i * 3)
    })
    this.clusterAnchors.forEach((p, k) => {
      const l = this.clusterLocals[k]
      l[0] = p[0] * fit.sx
      l[1] = p[1] * fit.sy
      l[2] = p[2] * fit.sz
    })
    this.geometry.attributes.position.needsUpdate = true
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
    this.camera.position.z = DISTANCE * fitDistanceFactor(this.world, this.locals.length, this.fit, DISTANCE)
    this.camera.updateMatrixWorld()
    this.mvp.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).multiply(this.group.matrixWorld)
    const e = this.mvp.elements
    for (let i = 0; i < this.locals.length; i++) {
      projectToScreen(this.locals[i], e, this.width, this.height, items[i])
      // The hot match always draws last (on top).
      this.depth[i] = this.hot[i] > 0.5 ? -Infinity : items[i].depth
    }
    for (let k = 0; k < this.clusterLocals.length; k++) {
      projectToScreen(this.clusterLocals[k], e, this.width, this.height, clusters[k])
    }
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
    this.renderer.dispose()
  }
}
