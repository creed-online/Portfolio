import type { EmbeddedProject } from '../data/projects'
import type { ScreenPoint } from '../latent/pick'
import { fallbackCoords, MARGINS } from './fit'
import type { Rotation } from './rotation'
import { DOT_PX, HOT_RING_PX, INFRARED, INK, PAPER, RING_WIDTH_PX, type PointStyles } from './styles'
import type { FigureView } from './view'

const NS = 'http://www.w3.org/2000/svg'

/**
 * Static fallback (no WebGL): the same layout as the front view, drawn as an SVG scatter
 * from x/y of `position`. Rotation is ignored.
 */
export class SVGView implements FigureView {
  readonly kind = 'svg' as const
  readonly svg: SVGSVGElement
  private readonly outer: SVGCircleElement[] = []
  private readonly core: SVGCircleElement[] = []
  private readonly groups: SVGGElement[] = []
  private readonly pct: { x: number; y: number }[]
  private readonly clusterPct: { x: number; y: number }[]
  readonly fade: Float32Array
  readonly clusterFade: Float32Array
  readonly scale: Float32Array
  readonly zAxis = { x: NaN, y: NaN }
  readonly edges = { x: { x: NaN, y: NaN, dx: NaN, dy: NaN, ox: NaN, oy: NaN }, y: { x: NaN, y: NaN, dx: NaN, dy: NaN, ox: NaN, oy: NaN } }
  private width = 1
  private height = 1

  constructor(host: HTMLElement, items: readonly EmbeddedProject[], clusterAnchors: readonly (readonly number[])[]) {
    this.fade = new Float32Array(items.length).fill(1)
    this.scale = new Float32Array(items.length).fill(1)
    this.clusterFade = new Float32Array(clusterAnchors.length).fill(1)
    this.svg = document.createElementNS(NS, 'svg')
    this.svg.setAttribute('class', 'fig1__svg')
    this.svg.setAttribute('aria-hidden', 'true')
    this.svg.setAttribute('focusable', 'false')
    this.pct = items.map((it) => fallbackCoords(it.position, MARGINS))
    this.clusterPct = clusterAnchors.map((p) => fallbackCoords(p, MARGINS))
    items.forEach((_, i) => {
      const g = document.createElementNS(NS, 'g')
      const a = document.createElementNS(NS, 'circle')
      const b = document.createElementNS(NS, 'circle')
      for (const c of [a, b]) {
        c.setAttribute('cx', `${this.pct[i].x}%`)
        c.setAttribute('cy', `${this.pct[i].y}%`)
        c.setAttribute('stroke', INK)
      }
      b.setAttribute('fill', INFRARED)
      b.setAttribute('stroke-width', '2')
      b.setAttribute('r', '10')
      g.append(a, b)
      this.svg.append(g)
      this.groups.push(g)
      this.outer.push(a)
      this.core.push(b)
    })
    host.append(this.svg)
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
  }

  setDepth(): void {}

  setFlight(): void {}

  setStyles(s: PointStyles): void {
    for (let i = 0; i < this.outer.length; i++) {
      const hot = s.hot[i] > 0.5
      const a = this.outer[i]
      const size = s.size[i]
      if (hot) {
        // Outer 2px ink ring around a paper ring, then the infrared core (2px ink border).
        const k = size / (DOT_PX.hot + 2 * HOT_RING_PX)
        a.setAttribute('r', String(size / 2 - 1))
        a.setAttribute('fill', PAPER)
        a.setAttribute('stroke', INK)
        a.setAttribute('stroke-width', '2')
        this.core[i].setAttribute('r', String(10 * k))
        this.core[i].style.display = ''
      } else {
        const filled = s.fill[i] > 0.5
        a.setAttribute('r', String(size / 2 - RING_WIDTH_PX / 2))
        a.setAttribute('fill', s.fill[i] > 1.5 ? INFRARED : filled ? INK : PAPER)
        a.setAttribute('stroke', s.fill[i] > 1.5 ? INFRARED : INK)
        a.setAttribute('stroke-width', String(RING_WIDTH_PX))
        this.core[i].style.display = 'none'
      }
      this.groups[i].setAttribute('opacity', String(s.alpha[i]))
      // Hot point paints last.
      if (hot) this.svg.append(this.groups[i])
    }
  }

  local(i: number): readonly number[] {
    const p = this.pct[i]
    return [p.x, p.y, 0]
  }

  localOf(position: readonly number[]): readonly number[] {
    const p = fallbackCoords(position, MARGINS)
    return [p.x, p.y, 0]
  }

  private readonly pt = { x: 0, y: 0 }

  projectPosition(position: readonly number[], out: ScreenPoint): void {
    const p = fallbackCoords(position, MARGINS, this.pt)
    out.x = (p.x / 100) * this.width
    out.y = (p.y / 100) * this.height
    out.depth = 0
  }

  frame(_rotation: Rotation, items: ScreenPoint[], clusters: ScreenPoint[]): void {
    for (let i = 0; i < this.pct.length; i++) {
      items[i].x = (this.pct[i].x / 100) * this.width
      items[i].y = (this.pct[i].y / 100) * this.height
      items[i].depth = 0
    }
    for (let k = 0; k < this.clusterPct.length; k++) {
      clusters[k].x = (this.clusterPct[k].x / 100) * this.width
      clusters[k].y = (this.clusterPct[k].y / 100) * this.height
      clusters[k].depth = 0
    }
  }

  dispose(): void {
    this.svg.remove()
  }
}
