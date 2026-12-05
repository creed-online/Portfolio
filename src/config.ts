/** Site-wide constants. Colours mirror the CSS custom properties in style.css. */

export const HERO_LINES = ['VARUN KUMAR', 'SAXENA'] as const
export const HERO_NAME = 'Varun Kumar Saxena'
export const HERO_SUBTITLE = 'AI Full-Stack Engineer'

export const DEFAULT_SEED = 42

export const PARTICLES = {
  desktop: 20000,
  mobile: 5000,
} as const

export function particleCount(mobile: boolean): number {
  return mobile ? PARTICLES.mobile : PARTICLES.desktop
}

/** Particle look. Keep in sync with --particle-* in style.css. */
export const COLORS = {
  background: '#05060a',
  noise: '#4a6cff',
  name: '#f2f5ff',
  accent: '#7cf0ff',
} as const

/** Point size in px at view depth 1 (about 3px at the camera distance). */
export const PARTICLE_SIZE = 40
export const MAX_PIXEL_RATIO = 2

export const CAMERA = {
  fov: 45,
  near: 0.1,
  far: 100,
  z: 12,
} as const

/** Volume the noise particles fill (half extents, world units). */
export const NOISE_VOLUME = { x: 9, y: 6, z: 5 } as const

/** Radius of the placeholder latent shell (replaced by the project cloud later). */
export const LATENT_RADIUS = 3

/** Fraction of the camera's visible width / height the name may occupy. */
export const NAME_FIT = { width: 0.86, height: 0.5 } as const
