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

/** Validates the API response. Throws on anything unexpected, so the UI shows its fallback. */
export function parseContributions(json: unknown): ContribData {
  const o = json as { total?: Record<string, unknown>; contributions?: unknown }
  if (!o || typeof o !== 'object' || !Array.isArray(o.contributions)) throw new Error('contributions: bad response')
  const days: ContribDay[] = o.contributions.map((d: unknown) => {
    const x = d as { date?: unknown; count?: unknown; level?: unknown }
    if (typeof x.date !== 'string' || !DATE_RE.test(x.date)) throw new Error('contributions: bad date')
    const count = Number(x.count)
    const level = Number(x.level)
    if (!Number.isInteger(count) || count < 0) throw new Error('contributions: bad count')
    if (!Number.isInteger(level) || level < 0 || level > 4) throw new Error('contributions: bad level')
    return { date: x.date, count, level: level as ContribDay['level'] }
  })
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const lastYear = Number(o.total?.lastYear)
  const total = Number.isFinite(lastYear) ? lastYear : days.reduce((s, d) => s + d.count, 0)
  return { total, days }
}

/** Day of week (0 = Sunday) of a YYYY-MM-DD date, independent of the visitor's time zone. */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

/**
 * Columns of 7 days (Sunday at the top), like GitHub's graph. The first column is padded with
 * nulls before the first day, the last one after the last day.
 */
export function layoutWeeks(days: readonly ContribDay[]): (ContribDay | null)[][] {
  const weeks: (ContribDay | null)[][] = []
  let week: (ContribDay | null)[] = []
  for (const day of days) {
    if (week.length === 0) for (let i = 0; i < weekday(day.date); i++) week.push(null)
    week.push(day)
    if (week.length === 7) {
      weeks.push(week)
      week = []
    }
  }
  if (week.length) {
    while (week.length < 7) week.push(null)
    weeks.push(week)
  }
  return weeks
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A label for each column where a new month starts (skipped if it would crowd the previous one). */
export function monthLabels(weeks: readonly (ContribDay | null)[][], minGap = 3): { col: number; label: string }[] {
  const out: { col: number; label: string }[] = []
  let prevMonth = -1
  weeks.forEach((week, col) => {
    const first = week.find((d): d is ContribDay => d !== null)
    if (!first) return
    const month = Number(first.date.slice(5, 7)) - 1
    if (month === prevMonth) return
    prevMonth = month
    if (out.length && col - out[out.length - 1].col < minGap) return
    // A partial first column whose month ends right away gets no label.
    if (col === 0 && weeks.length > 1) {
      const next = weeks[1].find((d): d is ContribDay => d !== null)
      if (next && next.date.slice(5, 7) !== first.date.slice(5, 7)) return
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

/** Fill opacity of the infrared square for each level (level 0 is an empty paper square). */
export const LEVEL_OPACITY: Readonly<Record<ContribDay['level'], number>> = { 0: 0, 1: 0.3, 2: 0.55, 3: 0.8, 4: 1 }

export const CELL = 11
export const GAP = 3
const LEFT = 30
const TOP = 18
const RIGHT = 14

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The calendar as SVG markup. Squares use classes (contrib__cell, l0..l4) so the colours come
 * from the site's CSS tokens (infrared on paper). Each square has a <title> for hover and
 * screen readers, and data-label for the caption readout.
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
