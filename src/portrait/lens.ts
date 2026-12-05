// "Denoise lens" geometry: where the circle sits and how big it is. Pure, so it's testable.

export const LENS = {
  radius: 76,
  /** Ring sits on the clip edge; the tag sits this far below the ring. */
  tagGap: 8,
  ease: 'clip-path .45s cubic-bezier(.16,1,.3,1)',
} as const

export const HINT = {
  idle: 'hover to look under the noise · tap on mobile',
  pinned: 'showing original · press again for dots',
} as const

export interface LensState {
  hover: boolean
  pinned: boolean
  /** Lens centre in the frame's local CSS px (unscaled layout coordinates). */
  x: number
  y: number
}

export interface RectLike {
  left: number
  top: number
  width: number
}

/**
 * Pointer position in the element's own layout px. Corrects for CSS zoom/transform scale:
 * getBoundingClientRect is in scaled px, the clip-path is in layout px (offsetWidth).
 */
export function localPoint(clientX: number, clientY: number, rect: RectLike, offsetWidth: number) {
  const k = offsetWidth / (rect.width || 1)
  return { x: (clientX - rect.left) * k, y: (clientY - rect.top) * k }
}

/** Radius that covers the whole frame from any point inside it. */
export function coverRadius(w: number, h: number): number {
  return Math.ceil(Math.hypot(w, h))
}

/** Where keyboard / tap-without-coordinates pins the lens: centred, a third down (the face). */
export function defaultCentre(w: number, h: number) {
  return { x: w / 2, y: h / 3 }
}

export interface LensView {
  radius: number
  clipPath: string
  transition: string
  ringVisible: boolean
  cursor: string
  hint: string
  pressed: 'true' | 'false'
}

export function lensView(s: LensState, w: number, h: number, reducedMotion = false): LensView {
  const radius = s.pinned ? coverRadius(w, h) : s.hover ? LENS.radius : 0
  const following = s.hover && !s.pinned
  return {
    radius,
    clipPath: `circle(${radius}px at ${s.x.toFixed(1)}px ${s.y.toFixed(1)}px)`,
    // While following the cursor the clip must track it with no lag.
    transition: following || reducedMotion ? 'none' : LENS.ease,
    ringVisible: following,
    cursor: following ? 'none' : 'pointer',
    hint: s.pinned ? HINT.pinned : HINT.idle,
    pressed: s.pinned ? 'true' : 'false',
  }
}
