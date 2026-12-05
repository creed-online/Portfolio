import type { Rng } from '../../utils/random'

/** The subset of ImageData we need, so sampling is testable without a DOM. */
export interface ImageLike {
  width: number
  height: number
  data: ArrayLike<number>
}

export interface SampleOptions {
  /** World-space width of the sampled shape. Height follows the image aspect. */
  worldWidth: number
  /** Total z jitter (points land in [-depth/2, depth/2]). Default 0. */
  depth?: number
  /** Alpha (0..255) a pixel needs to count as filled. Default 128. */
  threshold?: number
}

export interface SampledShape {
  /** count * 3 floats (x, y, z), centred on the origin. */
  positions: Float32Array
  /** World-space width and height of the shape's bounding box. */
  width: number
  height: number
}

/**
 * Sample exactly `count` points from the filled pixels of an RGBA image.
 * Without replacement while there are enough pixels, with replacement after that.
 * Each point gets sub-pixel jitter so duplicates never overlap exactly.
 * Image y grows downwards; world y grows upwards.
 * An empty image yields `count` points at the origin and a 0x0 shape.
 */
export function samplePointsFromImage(
  image: ImageLike,
  count: number,
  rng: Rng,
  options: SampleOptions,
): SampledShape {
  const { width, height, data } = image
  const threshold = options.threshold ?? 128
  const depth = options.depth ?? 0
  const n = Math.max(0, Math.floor(count))
  const positions = new Float32Array(n * 3)

  const filled: number[] = []
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (data[i * 4 + 3] >= threshold) {
        filled.push(i)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (filled.length === 0 || n === 0) {
    return { positions, width: 0, height: 0 }
  }

  const boxW = maxX + 1 - minX
  const boxH = maxY + 1 - minY
  const scale = options.worldWidth / boxW
  const worldH = boxH * scale

  // Partial Fisher-Yates: the first min(n, filled.length) picks are unique.
  const unique = Math.min(n, filled.length)
  for (let k = 0; k < unique; k++) {
    const j = k + Math.floor(rng() * (filled.length - k))
    const tmp = filled[k]
    filled[k] = filled[j]
    filled[j] = tmp
  }

  for (let k = 0; k < n; k++) {
    const pixel = k < unique ? filled[k] : filled[Math.floor(rng() * filled.length)]
    const px = (pixel % width) + rng()
    const py = Math.floor(pixel / width) + rng()
    const u = (px - minX) / boxW // 0..1
    const v = (py - minY) / boxH // 0..1
    positions[k * 3] = (u - 0.5) * options.worldWidth
    positions[k * 3 + 1] = (0.5 - v) * worldH
    positions[k * 3 + 2] = (rng() - 0.5) * depth
  }

  return { positions, width: options.worldWidth, height: worldH }
}
