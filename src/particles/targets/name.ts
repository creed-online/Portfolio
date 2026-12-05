import { HERO_LINES, HERO_LINES_NARROW, NARROW_NAME_WIDTH } from '../../config'
import { mulberry32 } from '../../utils/random'
import { samplePointsFromImage, type SampledShape } from './sample'

/** Space Grotesk (design.md §3) when it is loaded, otherwise a heavy system face. */
const DISPLAY_FAMILIES = ['Space Grotesk Variable', 'Space Grotesk'] as const
const FALLBACK_FAMILY = '"Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif'
const FONT_SIZE = 160
const LINE_HEIGHT = 1.05

/** Hero lines for a viewport width: three lines on narrow phones (design.md §5). */
export function nameLinesFor(viewportWidth: number): readonly string[] {
  return viewportWidth < NARROW_NAME_WIDTH ? HERO_LINES_NARROW : HERO_LINES
}

/** CSS font shorthand for sampling, preferring a loaded Space Grotesk. Browser only. */
export function nameFont(fontSize = FONT_SIZE): string {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined
  const family = DISPLAY_FAMILIES.find((f) => fonts?.check(`700 ${fontSize}px "${f}"`) && isLoaded(f))
  return family ? `700 ${fontSize}px "${family}"` : `900 ${fontSize}px ${FALLBACK_FAMILY}`
}

/** document.fonts.check() is true for fonts that don't exist at all, so look for a loaded face. */
function isLoaded(family: string): boolean {
  let found = false
  document.fonts.forEach((face) => {
    if (face.family.replace(/["']/g, '') === family && face.status === 'loaded') found = true
  })
  return found
}

/**
 * Resolves once Space Grotesk 700 is loaded (true) or it is clearly unavailable (false).
 * Never blocks first paint: callers sample with the fallback first and resample later.
 */
export async function waitForDisplayFont(timeoutMs = 3000): Promise<boolean> {
  if (typeof document === 'undefined' || !document.fonts) return false
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
  try {
    await Promise.race([
      Promise.all(DISPLAY_FAMILIES.map((f) => document.fonts.load(`700 200px "${f}"`))),
      timeout,
    ])
    await Promise.race([document.fonts.ready, timeout])
  } catch {
    return false
  }
  return DISPLAY_FAMILIES.some(isLoaded)
}

/** Draw the hero lines (white on transparent) on an offscreen canvas. Browser only. */
export function drawTextImage(lines: readonly string[], fontSize = FONT_SIZE): ImageData {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas not available')

  const font = nameFont(fontSize)
  ctx.font = font
  const pad = Math.ceil(fontSize * 0.1)
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width))
  const lineH = fontSize * LINE_HEIGHT
  canvas.width = Math.ceil(textW + pad * 2)
  canvas.height = Math.ceil(lineH * lines.length + pad * 2)

  // Resizing resets the context state.
  ctx.font = font
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => {
    ctx.fillText(line, canvas.width / 2, pad + lineH * (i + 0.5))
  })
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

/**
 * Name target in unit space: width 1, centred on the origin, slight z depth.
 * The particle system scales it to fit the viewport with a uniform.
 */
export function createNameTargets(
  count: number,
  seed: number,
  lines: readonly string[] = HERO_LINES,
): SampledShape {
  const image = drawTextImage(lines)
  return samplePointsFromImage(image, count, mulberry32(seed), {
    worldWidth: 1,
    depth: 0.02,
  })
}

/**
 * World scale for a unit-width shape so it fits the camera view at z = 0.
 * `shapeAspect` is height / width of the shape.
 */
export function fitScale(
  viewWidth: number,
  viewHeight: number,
  shapeAspect: number,
  maxWidthFrac: number,
  maxHeightFrac: number,
): number {
  const byWidth = viewWidth * maxWidthFrac
  if (shapeAspect <= 0) return byWidth
  const byHeight = (viewHeight * maxHeightFrac) / shapeAspect
  return Math.min(byWidth, byHeight)
}
