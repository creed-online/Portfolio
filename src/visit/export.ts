import { IS_UPWORK } from '../config'
import { getVisit } from './journal'
import { pdfFromJpeg } from './pdf'
import { POSTER_H, POSTER_W, buildPosterModel, drawPoster, posterText, type MapItem } from './poster'

/** Fonts the poster draws with; waiting for them avoids a fallback-font print. */
const FONTS = ['400 100px "Instrument Serif"', 'italic 400 100px "Instrument Serif"', '500 20px "IBM Plex Mono"', '400 20px "IBM Plex Mono"']

export async function renderPoster(items: readonly MapItem[]): Promise<HTMLCanvasElement> {
  const model = buildPosterModel({ state: getVisit(), items, now: new Date(), nowMs: Date.now(), upwork: IS_UPWORK })
  // Pass the poster's own text so the browser fetches the glyph subsets (e.g. latin-ext) it needs.
  const text = posterText(model)
  await Promise.all(FONTS.map((f) => document.fonts.load(f, text).catch(() => [])))
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = POSTER_W
  canvas.height = POSTER_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  drawPoster(ctx, model)
  return canvas
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode poster'))), type, q))

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function downloadPoster(items: readonly MapItem[], format: 'png' | 'pdf'): Promise<void> {
  const canvas = await renderPoster(items)
  const name = `portfolio-vol-01-issue-${new Date().toISOString().slice(0, 10)}`
  if (format === 'png') return download(await toBlob(canvas, 'image/png'), `${name}.png`)
  const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer())
  download(new Blob([pdfFromJpeg(jpeg, 'Portfolio, Vol. 01')], { type: 'application/pdf' }), `${name}.pdf`)
}
