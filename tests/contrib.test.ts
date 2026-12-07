import { afterEach, describe, expect, it, vi } from 'vitest'
import indexHtml from '../index.html?raw'
import {
  CONTRIB_API,
  contribCaption,
  contribSvg,
  dayLabel,
  layoutWeeks,
  monthLabels,
  parseContributions,
  weekday,
  type ContribDay,
} from '../src/contrib/data'
import { TIMEOUT_MS, load } from '../src/contrib/index'
import { findContactDetails } from '../src/upwork'

/** `n` consecutive days from `start` (YYYY-MM-DD), with counts from `count(i)`. */
function days(start: string, n: number, count: (i: number) => number = () => 0): ContribDay[] {
  const t0 = Date.parse(`${start}T00:00:00Z`)
  return Array.from({ length: n }, (_, i) => {
    const c = count(i)
    const level = (c === 0 ? 0 : Math.min(4, Math.ceil(c / 3))) as ContribDay['level']
    return { date: new Date(t0 + i * 86400000).toISOString().slice(0, 10), count: c, level }
  })
}

describe('contribution graph: data', () => {
  it('parses the API response (the shape github-contributions-api returns)', () => {
    const data = parseContributions({
      total: { lastYear: 5 },
      contributions: [
        { date: '2026-12-06', count: 2, level: 1 },
        { date: '2026-12-05', count: 3, level: 2 },
      ],
    })
    expect(data.total).toBe(5)
    expect(data.days.map((d) => d.date)).toEqual(['2026-12-05', '2026-12-06']) // sorted
  })

  it('sums the days when the total is missing', () => {
    expect(parseContributions({ contributions: [{ date: '2026-01-01', count: 4, level: 2 }] }).total).toBe(4)
  })

  it('rejects malformed responses, so the page shows its fallback', () => {
    expect(() => parseContributions(null)).toThrow()
    expect(() => parseContributions({ error: 'not found' })).toThrow()
    expect(() => parseContributions({ contributions: [{ date: 'yesterday', count: 1, level: 1 }] })).toThrow()
    expect(() => parseContributions({ contributions: [{ date: '2026-01-01', count: -1, level: 1 }] })).toThrow()
    expect(() => parseContributions({ contributions: [{ date: '2026-01-01', count: 1, level: 7 }] })).toThrow()
  })

  it('rejects impossible dates and non-number counts', () => {
    for (const date of ['2026-13-45', '2026-02-30', '2026-1-1']) {
      expect(() => parseContributions({ contributions: [{ date, count: 1, level: 1 }] }), date).toThrow(/bad date/)
    }
    for (const count of [null, '', true, '3', 1.5]) {
      expect(() => parseContributions({ contributions: [{ date: '2026-01-01', count, level: 1 }] }), String(count)).toThrow(/bad count/)
    }
  })

  it('keeps one entry per date', () => {
    const data = parseContributions({
      contributions: [
        { date: '2026-01-01', count: 1, level: 1 },
        { date: '2026-01-01', count: 4, level: 2 },
      ],
    })
    expect(data.days).toEqual([{ date: '2026-01-01', count: 4, level: 2 }])
  })

  it('fetches the live calendar for creed-online, last 12 months', () => {
    expect(CONTRIB_API).toBe('https://github-contributions-api.jogruber.de/v4/creed-online?y=last')
  })
})

describe('contribution graph: layout', () => {
  it('weekday is time-zone independent', () => {
    expect(weekday('2026-12-06')).toBe(0) // Sunday
    expect(weekday('2026-12-07')).toBe(1)
  })

  it('lays days out in Sunday-first columns of 7, padding the first and last weeks', () => {
    const weeks = layoutWeeks(days('2026-12-02', 10)) // Wed 2 Dec .. Fri 11 Dec
    expect(weeks).toHaveLength(2)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null])
    expect(weeks[0][3]?.date).toBe('2026-12-02')
    expect(weeks[1][0]?.date).toBe('2026-12-06')
    expect(weeks[1][5]?.date).toBe('2026-12-11')
    expect(weeks[1][6]).toBeNull()
  })

  it('a full year is 53 or 54 columns', () => {
    const weeks = layoutWeeks(days('2025-12-07', 366))
    expect(weeks.length).toBeGreaterThanOrEqual(53)
    expect(weeks.length).toBeLessThanOrEqual(54)
    expect(weeks.flat().filter(Boolean)).toHaveLength(366)
  })

  it('a gap in the data leaves an empty square, later days keep their weekday', () => {
    const all = days('2026-12-01', 14) // Tue 1 Dec .. Mon 14 Dec
    const gappy = all.filter((d) => d.date !== '2026-12-03')
    const weeks = layoutWeeks(gappy)
    expect(weeks[0][4]).toBeNull() // Thu 3 Dec missing
    expect(weeks[0][5]?.date).toBe('2026-12-04') // still on Friday
    expect(weeks[2][1]?.date).toBe('2026-12-14') // Monday
  })

  it('labels each month once, at the column where it starts', () => {
    const labels = monthLabels(layoutWeeks(days('2026-01-04', 120)))
    expect(labels.map((l) => l.label)).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May'])
    expect(labels[0].col).toBe(0)
    for (let i = 1; i < labels.length; i++) expect(labels[i].col - labels[i - 1].col).toBeGreaterThanOrEqual(3)
  })

  it('a month that only just shows in the first column gives way to the next month', () => {
    // Visits in the last days of a month: the full month after it must still get its label.
    for (const [start, want] of [['2025-12-26', 'Jan'], ['2025-11-28', 'Dec']] as const) {
      const labels = monthLabels(layoutWeeks(days(start, 366))).map((l) => l.label)
      expect(labels[0], start).toBe(want)
      expect(labels, start).toHaveLength(12)
    }
  })

  it('drops a month label that would crowd the next one', () => {
    // Starts on Sat 31 Jan: the first column is one January day, then February starts.
    const labels = monthLabels(layoutWeeks(days('2026-01-31', 60)))
    expect(labels[0].label).toBe('Feb')
  })
})

describe('contribution graph: SVG', () => {
  const data = parseContributions({
    total: { lastYear: 12 },
    contributions: days('2026-11-01', 35, (i) => (i % 5 === 0 ? 6 : i % 7 === 0 ? 12 : 0)),
  })
  const svg = contribSvg(data)

  it('draws one square per day, with the GitHub level as a class', () => {
    expect(svg.match(/<rect /g)).toHaveLength(35)
    expect(svg).toContain('class="contrib__cell l0"')
    expect(svg).toContain('class="contrib__cell l2"')
    expect(svg).toContain('class="contrib__cell l4"')
  })

  it('colours come from CSS classes (infrared), not hard-coded GitHub greens', () => {
    expect(svg).not.toMatch(/#(216e39|30a14e|40c463|9be9a8|39d353|0e4429|006d32|26a641)/i)
    expect(svg).not.toMatch(/fill="/)
  })

  it('every square has a readable label for hover and screen readers', () => {
    expect(svg).toContain('<title>6 contributions on Sun, 1 Nov 2026</title>')
    expect(svg).toContain('data-label="No contributions on Mon, 2 Nov 2026"')
    expect(svg).toMatch(/role="img" aria-label="12 contributions on GitHub in the last year"/)
  })

  it('labels one contribution in the singular', () => {
    expect(dayLabel({ date: '2026-12-05', count: 1, level: 1 })).toBe('1 contribution on Sat, 5 Dec 2026')
    expect(contribCaption(1)).toBe('1 contribution in the last year')
    expect(contribCaption(1399)).toBe('1,399 contributions in the last year')
  })

  it('leaves room on the right for a month label in the last column', () => {
    const weeks = layoutWeeks(data.days)
    const width = Number(svg.match(/viewBox="0 0 (\d+)/)?.[1])
    const lastLabelX = Math.max(...[...svg.matchAll(/class="contrib__month" x="(\d+)"/g)].map((m) => Number(m[1])))
    expect(width - lastLabelX).toBeGreaterThanOrEqual(20)
    expect(weeks.length).toBeGreaterThan(0)
  })

  it('has weekday and month labels', () => {
    expect(svg).toMatch(/class="contrib__wday"[^>]*>Mon</)
    expect(svg).toMatch(/class="contrib__month"[^>]*>Nov</)
  })
})

describe('contribution graph: page', () => {
  it('the Activity section sits right after the work index, before About', () => {
    const work = indexHtml.indexOf('id="work"')
    const activity = indexHtml.indexOf('id="activity"')
    const about = indexHtml.indexOf('id="about"')
    expect(work).toBeGreaterThan(0)
    expect(activity).toBeGreaterThan(work)
    expect(about).toBeGreaterThan(activity)
    expect(indexHtml).toContain('data-contrib-graph')
  })

  it('adds no contact details (safe for the Upwork copy)', () => {
    const section = indexHtml.slice(indexHtml.indexOf('id="activity"'), indexHtml.indexOf('id="about"'))
    expect(findContactDetails(section)).toEqual([])
  })
})

describe('contribution graph: fetching', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))

  it('returns the parsed calendar', async () => {
    const fake = vi.fn(() => ok({ total: { lastYear: 2 }, contributions: [{ date: '2026-12-06', count: 2, level: 1 }] }))
    const data = await load(fake as unknown as typeof fetch)
    expect(data.total).toBe(2)
    expect(fake).toHaveBeenCalledWith(CONTRIB_API, expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('rejects on an HTTP error', async () => {
    const fake = () => Promise.resolve(new Response('busy', { status: 500 }))
    await expect(load(fake as unknown as typeof fetch)).rejects.toThrow(/HTTP 500/)
  })

  it('rejects on a malformed body', async () => {
    await expect(load((() => ok({ nope: true })) as unknown as typeof fetch)).rejects.toThrow(/bad response/)
    const notJson = () => Promise.resolve(new Response('<html>', { status: 200 }))
    await expect(load(notJson as unknown as typeof fetch)).rejects.toThrow()
  })

  it('gives up after the timeout when the API hangs', async () => {
    vi.useFakeTimers()
    const hang = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
    const p = load(hang as unknown as typeof fetch)
    const check = expect(p).rejects.toThrow(/aborted/)
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS)
    await check
  })
})
