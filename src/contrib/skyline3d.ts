/**
 * The 3D contribution skyline (loaded on demand by src/contrib/index.ts, so three.js stays out of
 * the page-load bundle). Geometry comes from ./skyline; this file only builds and drives the scene.
 */
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from 'three'
import { dayLabel, type ContribData } from './data'
import {
  BAR,
  HOME,
  INK,
  canvasAspect,
  clampOrbit,
  fitDistance,
  skylineBars,
  skylineMonths,
  skylineSummary,
  swayOffset,
  type Bar,
} from './skyline'

const FOV = 22

export interface Skyline {
  update(data: ContribData): void
  dispose(): void
}

/** True when this browser can make a WebGL context (checked on a throwaway canvas). */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') ?? c.getContext('webgl')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}

function labelTexture(text: string): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 40
  const g = c.getContext('2d')!
  g.font = '400 26px "IBM Plex Mono", ui-monospace, monospace'
  g.fillStyle = '#6b665e'
  g.textBaseline = 'middle'
  g.fillText(text.toUpperCase(), 4, 21)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function createSkyline(
  host: HTMLElement,
  initial: ContribData,
  opts: { reducedMotion: boolean; onHover: (label: string) => void },
): Skyline {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  const canvas = renderer.domElement
  canvas.className = 'contrib__canvas'
  canvas.setAttribute('role', 'img')
  host.appendChild(canvas)

  const scene = new Scene()
  scene.add(new AmbientLight(0xffffff, 1.7))
  const sun = new DirectionalLight(0xffffff, 1.2)
  sun.position.set(-0.6, 1, 0.5)
  scene.add(sun)
  const camera = new PerspectiveCamera(FOV, 2.6, 1, 400)
  const world = new Group()
  scene.add(world)
  const raycaster = new Raycaster()

  let bars: Bar[] = []
  let cols = 53
  let mesh: InstancedMesh | null = null
  let data = initial
  let orbit = { ...HOME }
  let sway = 0
  let hovered = -1
  let dragging: { x: number; y: number; moved: boolean; id: number } | null = null
  let raf = 0
  let visible = true
  let disposed = false
  const disposables: { dispose(): void }[] = []
  const start = performance.now()

  const clearWorld = () => {
    world.clear()
    for (const d of disposables.splice(0)) d.dispose()
    mesh = null
  }

  const build = () => {
    clearWorld()
    const sky = skylineBars(data)
    bars = sky.bars
    cols = sky.cols
    canvas.setAttribute('aria-label', skylineSummary(data))

    const box = new BoxGeometry(BAR, 1, BAR)
    box.translate(0, 0.5, 0) // grows up from y = 0; scaled per bar
    const mat = new MeshLambertMaterial()
    mesh = new InstancedMesh(box, mat, Math.max(bars.length, 1))
    mesh.count = bars.length
    const m = new Matrix4()
    const col = new Color()
    const edge: number[] = []
    const h = BAR / 2
    bars.forEach((b, i) => {
      m.makeScale(1, b.height, 1).setPosition(b.x, 0, b.z)
      mesh!.setMatrixAt(i, m)
      mesh!.setColorAt(i, col.setHex(b.color)) // setHex reads sRGB, as the 2D colours are
      // Box outline as line segments: bottom ring, top ring, four verticals.
      const [x0, x1, z0, z1, y1] = [b.x - h, b.x + h, b.z - h, b.z + h, b.height]
      const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
      for (let k = 0; k < 4; k++) {
        const [ax, az] = c[k]
        const [bx, bz] = c[(k + 1) % 4]
        edge.push(ax, 0, az, bx, 0, bz, ax, y1, az, bx, y1, bz, ax, 0, az, ax, y1, az)
      }
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    world.add(mesh)

    const eg = new BufferGeometry()
    eg.setAttribute('position', new Float32BufferAttribute(edge, 3))
    const em = new LineBasicMaterial({ color: INK, transparent: true, opacity: 0.42 })
    world.add(new LineSegments(eg, em))

    // Month names lie flat on the ground along the front edge.
    const plane = new PlaneGeometry(4, 1.25)
    disposables.push(box, mat, mesh, eg, em, plane)
    for (const { x, label } of skylineMonths(data)) {
      const tex = labelTexture(label)
      const lm = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
      const label3d = new Mesh(plane, lm)
      label3d.rotation.x = -Math.PI / 2
      label3d.position.set(x - 0.5 + 2, 0.01, 3.5 + 1.1)
      world.add(label3d)
      disposables.push(tex, lm)
    }
    hovered = -1
    render()
  }

  const place = () => {
    const w = host.clientWidth || 600
    const aspect = canvasAspect(w)
    const h = Math.round(w / aspect)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h, false)
    canvas.style.width = '100%'
    canvas.style.height = `${h}px`
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }

  const render = () => {
    if (disposed) return
    const { yaw, pitch } = orbit
    const s = reducedOrDragging() ? 0 : sway
    const y = yaw + s
    const dist = fitDistance(cols / 2 + 3.5, 6.5, FOV, camera.aspect)
    const cp = Math.cos(pitch)
    camera.position.set(Math.sin(y) * cp * dist, 1.5 + Math.sin(pitch) * dist, Math.cos(y) * cp * dist)
    camera.lookAt(0, 1.2, 0.5)
    renderer.render(scene, camera)
  }
  const reducedOrDragging = () => opts.reducedMotion || dragging?.moved === true

  const loop = () => {
    raf = 0
    if (disposed || !visible || opts.reducedMotion) return
    sway = swayOffset((performance.now() - start) / 1000)
    render()
    raf = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (!raf && !disposed && visible && !opts.reducedMotion) raf = requestAnimationFrame(loop)
  }

  const pick = (e: PointerEvent) => {
    if (!mesh) return
    const r = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera)
    const hit = raycaster.intersectObject(mesh)[0]
    const id = hit?.instanceId ?? -1
    if (id === hovered) return
    hovered = id
    opts.onHover(id >= 0 ? dayLabel(bars[id].day) : '')
    canvas.style.cursor = id >= 0 ? 'pointer' : ''
  }

  const onDown = (e: PointerEvent) => {
    dragging = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }
    canvas.setPointerCapture(e.pointerId)
    pick(e)
  }
  const onMove = (e: PointerEvent) => {
    if (!dragging) return pick(e)
    const dx = e.clientX - dragging.x
    const dy = e.clientY - dragging.y
    if (!dragging.moved && Math.hypot(dx, dy) < 4) return
    if (!dragging.moved) orbit = clampOrbit({ yaw: orbit.yaw + sway, pitch: orbit.pitch }) // keep the view where it is
    dragging.moved = true
    dragging.x = e.clientX
    dragging.y = e.clientY
    orbit = clampOrbit({ yaw: orbit.yaw - dx * 0.006, pitch: orbit.pitch + dy * 0.005 })
    render()
  }
  const onUp = () => {
    if (dragging?.moved) {
      sway = 0 // the sway resumes around the new resting view
    }
    dragging = null
    kick()
  }
  const onLeave = () => {
    if (dragging) return
    hovered = -1
    opts.onHover('')
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)

  const ro = new ResizeObserver(() => {
    place()
    render()
  })
  ro.observe(host)
  const io = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting)
    if (visible) kick()
  })
  io.observe(host)

  place()
  build()
  kick()

  return {
    update(next) {
      data = next
      build()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      clearWorld()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
