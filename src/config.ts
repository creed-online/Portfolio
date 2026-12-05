/**
 * Site-wide constants. The editorial page tokens live in style.css; the particle / WebGL
 * constants below belong to the old dark experience (src/core, src/particles) and stay until
 * those modules are removed.
 */

export const HERO_LINES = ['VARUN KUMAR', 'SAXENA'] as const
/** Name layout below NARROW_NAME_WIDTH px (design.md §5: three lines on small phones). */
export const HERO_LINES_NARROW = ['VARUN', 'KUMAR', 'SAXENA'] as const
export const NARROW_NAME_WIDTH = 480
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

/** Particle and clear colours. Keep in sync with --bg / --p-* in style.css. */
export const COLORS = {
  background: '#050607',
  noise: '#6B7580',
  name: '#F4EFE4',
  star: '#8FA3BA',
  accent: '#FF5A36',
} as const

/**
 * Cluster colours (Okabe-Ito, lightened) and shape glyphs, matched by cluster name.
 * Clusters with other names take the remaining entries in order.
 */
export const CLUSTER_STYLES = [
  { name: 'LLM & Agents', color: '#56B4E9', glyph: '●', shape: 'circle' },
  { name: 'Full Stack', color: '#F0E442', glyph: '■', shape: 'square' },
  { name: 'Data & ML', color: '#3DDC97', glyph: '◆', shape: 'diamond' },
  { name: 'Infra', color: '#CC79A7', glyph: '▲', shape: 'triangle' },
] as const

/** Point size in px at view depth 1 (about 3px at the camera distance). */
export const PARTICLE_SIZE = 40
export const MAX_PIXEL_RATIO = 2

export const CAMERA = {
  fov: 45,
  near: 0.1,
  far: 120,
  z: 12,
} as const

/** Noise volume as a fraction of the visible view (x, y) plus a fixed depth (world units). */
export const NOISE_FILL = { x: 0.55, y: 0.6, depth: 5 } as const

/** Default noise volume (half extents, world units) for a 16:9 view. Scaled to the view at runtime. */
export const NOISE_VOLUME = { x: 9, y: 6, z: 5 } as const

/** Radius of the placeholder latent shell, used until the project data loads. */
export const LATENT_RADIUS = 3

/** Fraction of the camera's visible width / height the name may occupy. */
export const NAME_FIT = { width: 0.8, height: 0.5 } as const
export const NAME_FIT_MOBILE = { width: 0.88, height: 0.5 } as const

/** Scene C / D layout of the project cloud. */
export const LATENT = {
  /** World units per unit of item.position (positions are in [-1, 1]). */
  cloudScale: 3,
  /** Particles per item knot (about 300 in total, design.md §6). */
  particlesPerItem: 22,
  /** Never use more than this share of all particles for items. */
  maxItemShare: 0.2,
  /** Std-dev of the knot spread, in world units. */
  knotSpread: 0.11,
  /** Background star shell (world units). Must stay outside the cloud and the orbit range. */
  starInner: 32,
  starOuter: 64,
  /** Explorer camera direction (normalised at runtime) and fit margin. */
  explorerDirection: [0.45, 0.28, 1] as [number, number, number],
  fitMargin: 1.15,
  /** OrbitControls auto-rotation in rad/s (design.md §6). */
  autoRotate: 0.02,
  /** Seconds of no interaction before auto-rotation resumes. */
  autoRotateResume: 3,
  /** Brightness the cloud settles to behind the About section. */
  aboutDim: 0.35,
  /** Pick radius in CSS px for pointer and touch. */
  pickRadius: 22,
  pickRadiusTouch: 34,
} as const

/** Bloom: subtle, so the name never blurs. Off on mobile and low-end devices. */
export const BLOOM = {
  strength: 0.22,
  radius: 0.1,
  threshold: 0.8,
} as const

/** Adaptive quality (design.md §6): step down if frames stay slow. */
export const QUALITY = {
  slowFrameMs: 20,
  sustainSeconds: 2,
  warmupSeconds: 1.5,
} as const

export interface ContactInfo {
  email: string
  github: string
  linkedin: string
  /** Path under public/ (e.g. 'cv.pdf') or a full URL. The footer omits the CV link while unset. */
  cv?: string
}

/**
 * Footer contact links (rendered by src/ui/contact.ts).
 * TODO(owner): these are PLACEHOLDERS. Replace each value with your real details, and mirror
 * the email and LinkedIn URL in the footer of index.html (what visitors without JS see).
 * TODO(owner): to add a CV, put it at public/cv.pdf and add `cv: 'cv.pdf'` here.
 */
export const CONTACT: ContactInfo = {
  email: 'hello@example.com', // TODO(owner): placeholder
  github: 'https://github.com/creed-online', // TODO(owner): confirm
  linkedin: 'https://www.linkedin.com/in/your-handle', // TODO(owner): placeholder
}

/** Static portrait shown until (or instead of) the portrait module, relative to the site base. */
export const PORTRAIT_FALLBACK = 'portrait/portrait-infrared.webp'

export const DATA_URL = 'data/projects.embedded.json'
