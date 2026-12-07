import type { ScreenPoint } from '../latent/pick'
import type { EdgeAnchor } from './orbit'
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
  /**
   * How 3D the view is: 1 = full depth, 0 = flat (z collapsed, no depth cues, no frame).
   * The SVG fallback is always flat and ignores this.
   */
  setDepth(amount: number): void
  /** Per item (and cluster anchor), set by frame(): opacity factor and dot size scale from depth (1 = no cue). */
  readonly fade: Float32Array
  readonly clusterFade: Float32Array
  readonly scale: Float32Array
  /** Set by frame(): where the "UMAP-3" axis label goes (CSS px in the plot), or NaN. */
  readonly zAxis: { x: number; y: number }
  /** Set by frame(): the UMAP-1 and UMAP-2 box edges on screen (NaN when not on screen). */
  readonly edges: { x: EdgeAnchor; y: EdgeAnchor }
  /** Group-local position of item i (scaled), for framing. Not used by the SVG view. */
  local(i: number): readonly number[]
  /** Group-local position of an arbitrary point given in item-position space (the "you" dot), for framing. */
  localOf(position: readonly number[]): readonly number[]
  /** Project a point in item-position space with the matrix of the last frame(); same output as frame() writes for items. */
  projectPosition(position: readonly number[], out: ScreenPoint): void
  /**
   * Fly-through camera: look at the group-local point (fx, fy, fz), `amount` (0..1) of the way in from
   * the fitted view. null puts the camera back. The SVG fallback has no camera and ignores it.
   */
  setFlight(f: { fx: number; fy: number; fz: number; amount: number } | null): void
  dispose(): void
}
