/**
 * GitHub contribution calendar: data, layout and SVG markup (pure, no DOM).
 *
 * Data comes live from the public github-contributions-api.jogruber.de (no token, CORS enabled), which
 * reads the same calendar as the GitHub profile page. The browser can't call GitHub's own API without
 * exposing a token, and the site is static, so this is fetched on each visit (src/contrib/index.ts).
 */

export const GITHUB_USER = 'creed-online'
export const CONTRIB_API = `https://github-contributions-api.jogruber.de/v4/${GITHUB_USER}?y=last`
export const GITHUB_PROFILE = `https://github.com/${GITHUB_USER}`

export interface ContribDay {
  /** YYYY-MM-DD */
  date: string
  count: number
  /** GitHub's intensity bucket, 0 (none) to 4 (most). */
  level: 0 | 1 | 2 | 3 | 4
}

export interface ContribData {
  total: number
  days: ContribDay[]
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const DAY_MS = 86_400_000

/** Milliseconds (UTC midnight) of a YYYY-MM-DD date, or NaN if it isn't a real date. */
function dayMs(date: string): number {
  if (!DATE_RE.test(date)) return NaN
  const ms = Date.parse(`${date}T00:00:00Z`)
  // Date.parse rolls 2026-02-30 over to March: require a round trip.
  return Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date ? NaN : ms
}

/** Validates the API response. Throws on anything unexpected, so the UI shows its fallback. */
export function parseContributions(json: unknown): ContribData {
  const o = json as { total?: Record<string, unknown>; contributions?: unknown }
  if (!o || typeof o !== 'object' || !Array.isArray(o.contributions)) throw new Error('contributions: bad response')
  const byDate = new Map<string, ContribDay>()
  for (const d of o.contributions as unknown[]) {
    const x = (d ?? {}) as { date?: unknown; count?: unknown; level?: unknown }
    if (typeof x.date !== 'string' || Number.isNaN(dayMs(x.date))) throw new Error('contributions: bad date')
    const { count, level } = x
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) throw new Error('contributions: bad count')
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 4) throw new Error('contributions: bad level')
    byDate.set(x.date, { date: x.date, count, level: level as ContribDay['level'] }) // a repeated date keeps the last value
  }
  const days = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const lastYear = o.total?.lastYear
  const total =
    typeof lastYear === 'number' && Number.isInteger(lastYear) && lastYear >= 0 ? lastYear : days.reduce((s, d) => s + d.count, 0)
  return { total, days }
}

/** Day of week (0 = Sunday) of a YYYY-MM-DD date, independent of the visitor's time zone. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

/**
 * Columns of 7 days (Sunday at the top), like GitHub's graph. Each day goes in the column of its
 * week and the row of its weekday, so gaps in the data leave empty squares instead of shifting
 * later days. Missing slots (before the first day, after the last, in gaps) are null.
 */
export function layoutWeeks(days: readonly ContribDay[]): (ContribDay | null)[][] {
  if (!days.length) return []
  const first = dayMs(days[0].date)
  const sunday0 = first - weekday(days[0].date) * DAY_MS
  const weeks: (ContribDay | null)[][] = []
  for (const day of days) {
    const col = Math.floor((dayMs(day.date) - sunday0) / (7 * DAY_MS))
    while (weeks.length <= col) weeks.push([null, null, null, null, null, null, null])
    weeks[col][weekday(day.date)] = day
  }
  return weeks
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * A label for each column where a new month starts. When two labels would crowd each other, a
 * label in the first column (a month that only just shows) gives way to the next month, as on
 * GitHub; elsewhere the later label is skipped.
 */
export function monthLabels(weeks: readonly (ContribDay | null)[][], minGap = 3): { col: number; label: string }[] {
  const out: { col: number; label: string }[] = []
  let prevMonth = -1
  weeks.forEach((week, col) => {
    const first = week.find((d): d is ContribDay => d !== null)
    if (!first) return
    const month = Number(first.date.slice(5, 7)) - 1
    if (month === prevMonth) return
    prevMonth = month
    const last = out[out.length - 1]
    if (last && col - last.col < minGap) {
      if (last.col === 0) out[out.length - 1] = { col, label: MONTHS[month] }
      return
    }
    out.push({ col, label: MONTHS[month] })
  })
  return out
}

/** "3 contributions on Fri, 5 Dec 2026" */
export function dayLabel(day: ContribDay): string {
  const d = new Date(`${day.date}T00:00:00Z`)
  const date = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const n = day.count === 0 ? 'No contributions' : `${day.count} contribution${day.count === 1 ? '' : 's'}`
  return `${n} on ${date}`
}

export const CELL = 11
export const GAP = 3
const LEFT = 30
const TOP = 18
const RIGHT = 14

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The calendar as SVG markup. Squares use classes (contrib__cell, l0..l4) so the colours come
 * from the site's CSS tokens (infrared on paper; opacities in style.css). Each square has a <title>
 * (the browser's hover tooltip) and data-label for the caption readout. Screen readers get the
 * SVG's aria-label summary: role="img" hides the 365 squares from them on purpose.
 */
export function contribSvg(data: ContribData): string {
  const weeks = layoutWeeks(data.days)
  const step = CELL + GAP
  // RIGHT leaves room for a month label that starts in one of the last columns.
  const width = LEFT + weeks.length * step - GAP + RIGHT
  const height = TOP + 7 * step - GAP
  const parts: string[] = []
  for (const { col, label } of monthLabels(weeks)) {
    parts.push(`<text class="contrib__month" x="${LEFT + col * step}" y="10">${label}</text>`)
  }
  for (const [row, label] of [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']] as const) {
    parts.push(`<text class="contrib__wday" x="0" y="${TOP + row * step + CELL - 2}">${label}</text>`)
  }
  weeks.forEach((week, col) => {
    week.forEach((day, row) => {
      if (!day) return
      const label = esc(dayLabel(day))
      parts.push(
        `<rect class="contrib__cell l${day.level}" x="${LEFT + col * step}" y="${TOP + row * step}" width="${CELL}" height="${CELL}" rx="2" data-label="${label}"><title>${label}</title></rect>`,
      )
    })
  })
  const summary = `${data.total} contributions on GitHub in the last year`
  return `<svg class="contrib__svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(summary)}">${parts.join('')}</svg>`
}

/** Caption text: "399 contributions in the last year". */
export function contribCaption(total: number): string {
  return `${total.toLocaleString('en-IN')} contribution${total === 1 ? '' : 's'} in the last year`
}
