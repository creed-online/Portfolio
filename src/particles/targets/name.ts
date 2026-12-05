import { HERO_LINES } from '../../config'
import { mulberry32 } from '../../utils/random'
import { samplePointsFromImage, type SampledShape } from './sample'

const FONT_FAMILY = '"Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif'
const FONT_SIZE = 160
const LINE_HEIGHT = 1.08

/** Draw the hero lines (white on transparent) on an offscreen canvas. Browser only. */
export function drawTextImage(lines: readonly string[], fontSize = FONT_SIZE): ImageData {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas not available')

  const font = `900 ${fontSize}px ${FONT_FAMILY}`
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
