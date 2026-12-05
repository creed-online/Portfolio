import type { ScreenPoint } from '../latent/pick'
import type { Rotation } from './rotation'
import type { PointStyles } from './styles'

/** What the figure needs from a renderer (WebGL or the static SVG fallback). */
export interface FigureView {
  readonly kind: 'webgl' | 'svg'
  /** Plot size in CSS px. */
  resize(width: number, height: number): void
  setStyles(styles: PointStyles): void
  /**
   * Draw with the given rotation and write each item's and each cluster anchor's screen
   * position (CSS px inside the plot) into the preallocated arrays.
   */
  frame(rotation: Rotation, items: ScreenPoint[], clusters: ScreenPoint[]): void
  /** Group-local position of item i (scaled), for framing. Not used by the SVG view. */
  local(i: number): readonly number[]
  dispose(): void
}
