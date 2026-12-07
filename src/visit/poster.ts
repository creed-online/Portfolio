import { formatDate, formatDuration, issueNumber, secondsOnPage, type VisitState } from './journal'

/**
 * The "Print this issue" poster: a one-off risograph-style print of the visitor's session.
 * Everything here is pure (maths, text, and drawing through a small context interface), so it
 * runs in Node with a recording fake context. Two ink plates, ink and infrared, are drawn with
 * multiply blending and a slight misregistration.
 */

export const POSTER_W = 1240
export const POSTER_H = 1754
const M = 80

export const PAPER = '#efece6'
export const INK = '#121212'
export const INFRARED = '#ff2e4d'
const SERIF = '"Instrument Serif", Georgia, "Times New Roman", serif'
const MONO = '"IBM Plex Mono", ui-monospace, Consolas, monospace'

export type Ctx = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'globalAlpha'
  | 'globalCompositeOperation'
  | 'fillRect'
  | 'strokeRect'
  | 'fillText'
  | 'measureText'
  | 'beginPath'
  | 'closePath'
  | 'moveTo'
  | 'lineTo'
  | 'arc'
  | 'fill'
  | 'stroke'
  | 'save'
  | 'restore'
  | 'translate'
  | 'rotate'
  | 'setLineDash'
>

export interface MapItem {
  id: string
  title: string
  kind: 'project' | 'skill' | 'tool'
  position: readonly number[]
}

export interface PosterInput {
  state: VisitState
  items: readonly MapItem[]
  now: Date
  /** Epoch ms for the elapsed-time calculation. */
  nowMs: number
  upwork: boolean
}

export const SITE_URL = 'varunkumarsaxena.tech'
export const SITE_URL_UPWORK = 'varunkumarsaxena.tech/upwork'

const SECTION_LABELS: Record<string, string> = {
  hero: 'Intro',
  latent: 'Fig. 1',
  work: 'Work',
  activity: 'Activity',
  about: 'About',
  infotree: 'Infotree',
  contact: 'Contact',
}
/** Sections on the page, for "n of N". */
export const SECTION_COUNT = Object.keys(SECTION_LABELS).length

export interface MapPoint {
  id: string
  title: string
  kind: MapItem['kind']
  /** 0..1 inside the map frame (y down). */
  x: number
  y: number
}

export interface PosterModel {
  issue: string
  dateLine: string
  url: string
  seconds: number
  duration: string
  sectionLabels: string[]
  sectionsLine: string
  query: string | null
  matches: { rank: string; title: string; percent: string }[]
  opened: string[]
  points: MapPoint[]
  /** The visitor's trail, normalised like `points`. */
  trail: { x: number; y: number; label: string; kind: 'focus' | 'open' | 'query' }[]
  headline: string
  isEmpty: boolean
}

/** Maps item positions (x, y) into the unit square, flipping y so up is up. */
export function normalisePoints(items: readonly MapItem[]): MapPoint[] {
  if (!items.length) return []
  const xs = items.map((i) => i.position[0])
  const ys = items.map((i) => i.position[1])
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const sx = maxX - minX || 1
  const sy = maxY - minY || 1
  const pad = 0.06
  return items.map((it) => ({
    id: it.id,
    title: it.title,
    kind: it.kind,
    x: pad + ((it.position[0] - minX) / sx) * (1 - 2 * pad),
    y: pad + (1 - (it.position[1] - minY) / sy) * (1 - 2 * pad),
  }))
}

export function buildPosterModel(input: PosterInput): PosterModel {
  const { state, items, now, upwork } = input
  const points = normalisePoints(items)
  const byId = new Map(points.map((p) => [p.id, p]))
  const titleOf = (id: string) => byId.get(id)?.title ?? id

  // Normalise a query position with the same transform as the items.
  const xs = items.map((i) => i.position[0])
  const ys = items.map((i) => i.position[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const sx = (Math.max(...xs) - minX) || 1
  const sy = (Math.max(...ys) - minY) || 1
  const pad = 0.06
  const clamp = (v: number) => Math.max(0.01, Math.min(0.99, v))
  const toUnit = (p: readonly number[]) => ({
    x: clamp(pad + ((p[0] - minX) / sx) * (1 - 2 * pad)),
    y: clamp(pad + (1 - (p[1] - minY) / sy) * (1 - 2 * pad)),
  })

  const trail: PosterModel['trail'] = []
  for (const stop of state.path) {
    if (stop.kind === 'query') {
      if (items.length) trail.push({ ...toUnit(stop.position), label: 'you', kind: 'query' })
    } else {
      const p = byId.get(stop.id)
      if (p) trail.push({ x: p.x, y: p.y, label: p.title, kind: stop.kind })
    }
  }

  const embed = state.embeds[state.embeds.length - 1] ?? null
  const seconds = secondsOnPage(state, input.nowMs)
  const sectionLabels = state.sections.map((s) => SECTION_LABELS[s] ?? s)
  const opened = state.opened.map(titleOf)
  const isEmpty = !embed && !opened.length && trail.length === 0 && sectionLabels.length <= 1

  return {
    issue: issueNumber(now),
    dateLine: `Printed for you on ${formatDate(now)}`,
    url: upwork ? SITE_URL_UPWORK : SITE_URL,
    seconds,
    duration: formatDuration(seconds),
    sectionLabels,
    sectionsLine: `${Math.min(sectionLabels.length, SECTION_COUNT)} of ${SECTION_COUNT} sections read`,
    query: embed?.query || null,
    matches: (embed?.nearest ?? []).slice(0, 3).map((m, i) => ({
      rank: String(i + 1).padStart(2, '0'),
      title: m.title,
      percent: `${Math.round(Math.max(0, Math.min(1, m.score)) * 100)}%`,
    })),
    opened,
    points,
    trail,
    headline: isEmpty ? 'A quiet read.' : 'Your visit, in print.',
    isEmpty,
  }
}

/** Every string the poster can draw, for font loading. */
export function posterText(m: PosterModel): string {
  return [
    m.dateLine, m.headline, m.url, m.issue, m.duration, m.sectionsLine, m.query ?? '',
    ...m.sectionLabels, ...m.opened, ...m.matches.map((x) => x.title), ...m.trail.map((t) => t.label),
  ].join(' ')
}

// ---- text helpers ----

/** Greedy word wrap. The last line gets an ellipsis if the text had to be cut. */
export function wrapLines(measure: (s: string) => number, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  let i = 0
  for (; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i]
    if (measure(next) <= maxW || !cur) cur = next
    else {
      lines.push(cur)
      cur = words[i]
      if (lines.length === maxLines) break
    }
  }
  if (lines.length < maxLines && cur) {
    lines.push(cur)
    i = words.length
  }
  if (i < words.length || lines.length > maxLines) {
    let last = lines[maxLines - 1] ?? ''
    while (last && measure(last + '…') > maxW) last = last.slice(0, -1).trimEnd()
    lines.length = maxLines
    lines[maxLines - 1] = last + '…'
  }
  return lines
}

/** Largest font size (<= start) at which `text` fits `maxW`, given the width at `start`. */
export function fitSize(widthAtStart: number, start: number, maxW: number): number {
  return widthAtStart <= maxW ? start : Math.floor((start * maxW) / widthAtStart)
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Centres of a halftone dot screen inside a disc: [x, y, radius] triples, bigger towards the left. */
export function halftoneDots(cx: number, cy: number, R: number, pitch: number, angle: number): [number, number, number][] {
  const out: [number, number, number][] = []
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const n = Math.ceil(R / pitch)
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const lx = i * pitch
      const ly = j * pitch
      const d = Math.hypot(lx, ly)
      if (d > R) continue
      const x = cx + lx * c - ly * s
      const y = cy + lx * s + ly * c
      const tone = 0.15 + 0.85 * Math.max(0, Math.min(1, (1 - (lx / R + 1) / 2) * (1 - 0.5 * (d / R))))
      const r = (pitch / 2) * 1.05 * Math.sqrt(tone)
      if (r > 0.6) out.push([x, y, r])
    }
  }
  return out
}

// ---- drawing ----

type Plate = 'ink' | 'red'

function dots(ctx: Ctx, list: readonly (readonly [number, number, number])[]): void {
  ctx.beginPath()
  for (const [x, y, r] of list) {
    ctx.moveTo(x + r, y)
    ctx.arc(x, y, r, 0, Math.PI * 2)
  }
  ctx.fill()
}

const MAP = { x: M, y: 770, w: POSTER_W - 2 * M, h: 500 }

function drawPlate(ctx: Ctx, plate: Plate, model: PosterModel): void {
  const color = plate === 'ink' ? INK : INFRARED
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const measure = (font: string) => (s: string) => {
    ctx.font = font
    return ctx.measureText(s).width
  }

  if (plate === 'ink') {
    // Masthead
    ctx.font = `500 22px ${MONO}`
    ctx.fillText('PORTFOLIO / AI, SET IN TYPE', M, 100)
    ctx.textAlign = 'right'
    ctx.fillText(`ISSUE ${model.issue}`, POSTER_W - M, 100)
    ctx.textAlign = 'left'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(M, 122)
    ctx.lineTo(POSTER_W - M, 122)
    ctx.stroke()
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(M, 130)
    ctx.lineTo(POSTER_W - M, 130)
    ctx.stroke()

    // Big title
    ctx.font = `400 400px ${SERIF}`
    const w = ctx.measureText('Vol. 01').width
    const size = fitSize(w, 400, POSTER_W - 2 * M + 20)
    ctx.font = `400 ${size}px ${SERIF}`
    ctx.fillText('Vol. 01', M - 12, 520)
    ctx.font = `italic 400 64px ${SERIF}`
    ctx.fillText(model.headline, M, 640)
    ctx.font = `400 20px ${MONO}`
    ctx.fillText('VARUN KUMAR SAXENA / SELECTED WORK, EMBEDDED', M, 690)

    // Map frame and dots
    ctx.lineWidth = 2
    ctx.strokeRect(MAP.x, MAP.y, MAP.w, MAP.h)
    ctx.font = `400 18px ${MONO}`
    ctx.fillText('FIG. 1 / THE WORK MAP, AND WHERE YOU WENT', MAP.x, MAP.y - 14)
    const px = (p: { x: number; y: number }) => [MAP.x + p.x * MAP.w, MAP.y + p.y * MAP.h] as const
    ctx.lineWidth = 2
    for (const p of model.points) {
      const [x, y] = px(p)
      ctx.beginPath()
      ctx.arc(x, y, p.kind === 'project' ? 9 : 6, 0, Math.PI * 2)
      if (p.kind === 'project') ctx.fill()
      else ctx.stroke()
    }
    // Label the places the visitor touched.
    ctx.font = `500 17px ${MONO}`
    const labelled = new Set<string>()
    for (const t of model.trail) {
      if (t.kind === 'query' || labelled.has(t.label) || labelled.size >= 8) continue
      labelled.add(t.label)
      const p = model.points.find((q) => q.title === t.label)
      if (!p) continue
      const [x, y] = px(p)
      const right = p.x < 0.7
      ctx.textAlign = right ? 'left' : 'right'
      ctx.fillText(t.label.toUpperCase(), x + (right ? 16 : -16), y - 14)
    }
    ctx.textAlign = 'left'
    if (!model.trail.length) {
      ctx.font = `italic 400 44px ${SERIF}`
      ctx.textAlign = 'center'
      ctx.fillText('No trail yet. The map is waiting.', MAP.x + MAP.w / 2, MAP.y + MAP.h / 2 + 14)
      ctx.textAlign = 'left'
    }

    // Three columns
    const gap = 44
    const colW = (POSTER_W - 2 * M - 2 * gap) / 3
    const top = 1350
    const heading = (i: number, text: string) => {
      const x = M + i * (colW + gap)
      ctx.font = `500 18px ${MONO}`
      ctx.fillText(text, x, top)
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x, top + 12)
      ctx.lineTo(x + colW, top + 12)
      ctx.stroke()
      return x
    }
    // 1. Searched
    let x = heading(0, 'YOU ASKED')
    if (model.query) {
      const f = `italic 400 44px ${SERIF}`
      wrapLines(measure(f), `\u201C${model.query}\u201D`, colW, 3).forEach((line, i) => {
        ctx.font = f
        ctx.fillText(line, x, top + 66 + i * 48)
      })
      ctx.font = `400 19px ${MONO}`
      model.matches.forEach((m, i) => {
        const y = top + 66 + 3 * 48 + 22 + i * 30
        const f2 = `400 19px ${MONO}`
        const [title] = wrapLines(measure(f2), m.title, colW - 90, 1)
        ctx.font = f2
        ctx.fillText(`${m.rank} ${title}`, x, y)
        ctx.textAlign = 'right'
        ctx.fillText(m.percent, x + colW, y)
        ctx.textAlign = 'left'
      })
    } else {
      ctx.font = `italic 400 40px ${SERIF}`
      wrapLines(measure(`italic 400 40px ${SERIF}`), 'No question put to the map. Fig. 1 takes one.', colW, 4).forEach((l, i) => {
        ctx.fillText(l, x, top + 62 + i * 44)
      })
    }
    // 2. Opened
    x = heading(1, 'YOU OPENED')
    if (model.opened.length) {
      ctx.font = `400 42px ${SERIF}`
      model.opened.slice(0, 5).forEach((t, i) => {
        const [line] = wrapLines(measure(`400 42px ${SERIF}`), t, colW - 40, 1)
        ctx.font = `400 42px ${SERIF}`
        ctx.fillText(line, x + 40, top + 62 + i * 52)
        ctx.font = `400 18px ${MONO}`
        ctx.fillText(String(i + 1).padStart(2, '0'), x, top + 58 + i * 52)
      })
      if (model.opened.length > 5) {
        ctx.font = `400 18px ${MONO}`
        ctx.fillText(`+ ${model.opened.length - 5} more`, x, top + 62 + 5 * 52)
      }
    } else {
      ctx.font = `italic 400 40px ${SERIF}`
      wrapLines(measure(`italic 400 40px ${SERIF}`), 'Nothing opened, yet. The work index is above.', colW, 4).forEach((l, i) => {
        ctx.fillText(l, x, top + 62 + i * 44)
      })
    }
    // 3. Time
    x = heading(2, 'YOU STAYED')
    ctx.font = `400 84px ${SERIF}`
    ctx.fillText(model.duration, x, top + 96)
    ctx.font = `400 19px ${MONO}`
    ctx.fillText(model.sectionsLine.toUpperCase(), x, top + 140)
    wrapLines(measure(`400 19px ${MONO}`), model.sectionLabels.join(' / '), colW, 3).forEach((l, i) => {
      ctx.font = `400 19px ${MONO}`
      ctx.fillText(l, x, top + 176 + i * 28)
    })

    // Colophon
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(M, 1630)
    ctx.lineTo(POSTER_W - M, 1630)
    ctx.stroke()
    ctx.font = `italic 400 36px ${SERIF}`
    ctx.fillText(model.dateLine, M, 1688)
    ctx.font = `500 24px ${MONO}`
    ctx.textAlign = 'right'
    ctx.fillText(model.url, POSTER_W - M, 1686)
    ctx.textAlign = 'left'
  } else {
    // Infrared plate: halftone sun, issue number, header band, the trail.
    ctx.fillRect(M, 148, 180, 14)
    ctx.globalAlpha = 0.9
    dots(ctx, halftoneDots(940, 385, 235, 12, Math.PI / 12))
    ctx.globalAlpha = 1
    ctx.font = `italic 400 96px ${SERIF}`
    ctx.textAlign = 'right'
    ctx.fillText(`No. ${model.issue}`, POSTER_W - M, 640)
    ctx.textAlign = 'left'

    const px = (p: { x: number; y: number }) => [MAP.x + p.x * MAP.w, MAP.y + p.y * MAP.h] as const
    const trail = model.trail
    if (trail.length) {
      ctx.lineWidth = 5
      ctx.beginPath()
      trail.forEach((t, i) => {
        const [x, y] = px(t)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
      ctx.font = `500 16px ${MONO}`
      trail.forEach((t, i) => {
        const [x, y] = px(t)
        ctx.beginPath()
        if (t.kind === 'query') {
          ctx.arc(x, y, 16, 0, Math.PI * 2)
          ctx.stroke()
          ctx.arc(x, y, 5, 0, Math.PI * 2)
        } else ctx.arc(x, y, i === trail.length - 1 ? 14 : 10, 0, Math.PI * 2)
        ctx.fill()
      })
      const [sx, sy] = px(trail[0])
      ctx.font = `500 18px ${MONO}`
      ctx.fillText('START', sx + 18, sy + 28)
    }
    // Opened rows get a bar in the margin column.
    model.opened.slice(0, 5).forEach((_, i) => ctx.fillRect(M + colWidthPlusGap() * 1, 1350 + 62 + i * 52 - 36, 6, 40))
  }
}

function colWidthPlusGap(): number {
  const gap = 44
  return (POSTER_W - 2 * M - 2 * gap) / 3 + gap - 14
}

/** Draws the whole poster at POSTER_W x POSTER_H. */
export function drawPoster(ctx: Ctx, model: PosterModel): void {
  const rand = rng(Number(model.issue.replace('.', '')) || 1)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, POSTER_W, POSTER_H)

  // Paper grain
  ctx.fillStyle = INK
  ctx.globalAlpha = 0.05
  for (let i = 0; i < 900; i++) ctx.fillRect(rand() * POSTER_W, rand() * POSTER_H, 1 + rand() * 2, 1 + rand() * 2)
  ctx.globalAlpha = 1

  ctx.globalCompositeOperation = 'multiply'
  // Infrared plate first, a little off register; the ink plate sits true.
  ctx.save()
  ctx.translate(5, -4)
  ctx.rotate(0.0014)
  drawPlate(ctx, 'red', model)
  ctx.restore()
  ctx.save()
  drawPlate(ctx, 'ink', model)
  ctx.restore()

  // Ink halftone speckle over everything: uneven ink coverage.
  ctx.globalAlpha = 0.08
  ctx.fillStyle = PAPER
  ctx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 700; i++) ctx.fillRect(rand() * POSTER_W, rand() * POSTER_H, 1 + rand() * 3, 1 + rand() * 3)
  ctx.globalAlpha = 1
}
