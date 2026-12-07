import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { layoutWeeks, type ContribData, type ContribDay } from '../src/contrib/data'
import {
  FLAT,
  HOME,
  INFRARED,
  MAX_HEIGHT,
  MIN_STUB,
  MODE_KEY,
  PAPER,
  PITCH_RANGE,
  ROW_HOVER,
  YAW_RANGE,
  barHeight,
  canvasAspect,
  clampOrbit,
  fitDistance,
  gridPosition,
  levelColor,
  mixHex,
  readMode,
  skylineBars,
  skylineMonths,
  skylineSummary,
  swayOffset,
  writeMode,
} from '../src/contrib/skyline'

function days(start: string, n: number, count: (i: number) => number = () => 0): ContribDay[] {
  const t0 = Date.parse(`${start}T00:00:00Z`)
  return Array.from({ length: n }, (_, i) => {
    const c = count(i)
    const level = (c === 0 ? 0 : Math.min(4, Math.ceil(c / 3))) as ContribDay['level']
    return { date: new Date(t0 + i * 86400000).toISOString().slice(0, 10), count: c, level }
  })
}
const data = (d: ContribDay[]): ContribData => ({ total: d.reduce((s, x) => s + x.count, 0), days: d })

describe('skyline: bar heights', () => {
  it('draws zero days as flat tiles and any activity as at least a stub', () => {
    expect(barHeight(0, 10)).toBe(FLAT)
    expect(barHeight(1, 100)).toBeGreaterThan(MIN_STUB)
    expect(barHeight(1, 100)).toBeLessThan(MIN_STUB + 1.5)
  })
  it('tops out at MAX_HEIGHT and grows monotonically (sqrt scale)', () => {
    expect(barHeight(40, 40)).toBeCloseTo(MAX_HEIGHT)
    expect(barHeight(99, 40)).toBeCloseTo(MAX_HEIGHT) // clamped
    let prev = 0
    for (let c = 1; c <= 40; c++) {
      const h = barHeight(c, 40)
      expect(h).toBeGreaterThan(prev)
      prev = h
    }
    // sqrt: a quarter of the max count is half the span, not a quarter
    expect(barHeight(10, 40)).toBeCloseTo(MIN_STUB + 0.5 * (MAX_HEIGHT - MIN_STUB))
  })
  it('survives a year with no activity', () => {
    expect(barHeight(0, 0)).toBe(FLAT)
    expect(barHeight(5, 0)).toBe(FLAT)
  })
})

describe('skyline: colours', () => {
  it('level 0 is the grey tile, level 4 solid infrared, others infrared over paper at the 2D opacities', () => {
    expect(levelColor(0)).toBe(ROW_HOVER)
    expect(levelColor(4)).toBe(INFRARED)
    expect(levelColor(1)).toBe(mixHex(PAPER, INFRARED, 0.3))
    expect(levelColor(2)).toBe(mixHex(PAPER, INFRARED, 0.55))
    expect(levelColor(3)).toBe(mixHex(PAPER, INFRARED, 0.8))
  })
  it('gets stronger with each level (red channel stays high, green falls)', () => {
    const g = [1, 2, 3, 4].map((l) => (levelColor(l) >> 8) & 255)
    expect(g).toEqual([...g].sort((a, b) => b - a))
    expect(new Set(g).size).toBe(4)
  })
  it('mixes hex colours', () => {
    expect(mixHex(0x000000, 0xffffff, 0.5)).toBe(0x808080)
    expect(mixHex(0x102030, 0x102030, 0.7)).toBe(0x102030)
  })
})

describe('skyline: grid', () => {
  it('centres the 53 x 7 grid on the origin', () => {
    expect(gridPosition(0, 0, 53)).toEqual({ x: -26, z: -3 })
    expect(gridPosition(26, 3, 53)).toEqual({ x: 0, z: 0 })
    expect(gridPosition(52, 6, 53)).toEqual({ x: 26, z: 3 })
  })
  it('puts each day where layoutWeeks puts it, and skips empty slots', () => {
    // 2026-12-02 is a Wednesday: slots before it (Sun-Tue) stay empty
    const d = data(days('2026-12-02', 10, (i) => (i === 3 ? 6 : 0)))
    const { bars, cols } = skylineBars(d)
    const weeks = layoutWeeks(d.days)
    expect(cols).toBe(weeks.length)
    expect(bars).toHaveLength(10)
    for (const b of bars) {
      expect(weeks[b.col][b.row]).toBe(b.day)
      expect(b).toMatchObject(gridPosition(b.col, b.row, cols))
    }
    const busy = bars.find((b) => b.day.count === 6)!
    expect(busy.height).toBeCloseTo(MAX_HEIGHT)
    expect(busy.color).toBe(levelColor(busy.day.level))
    expect(bars.filter((b) => b.day.count === 0).every((b) => b.height === FLAT)).toBe(true)
  })
  it('handles an empty calendar', () => {
    expect(skylineBars(data([]))).toEqual({ bars: [], cols: 0 })
  })
  it('labels months along the grid at their first column', () => {
    const m = skylineMonths(data(days('2026-01-01', 365)))
    expect(m[0].label).toBe('Jan')
    expect(m.map((x) => x.x)).toEqual([...m.map((x) => x.x)].sort((a, b) => a - b))
    expect(m.length).toBeGreaterThanOrEqual(11)
  })
  it('summarises for screen readers', () => {
    expect(skylineSummary(data(days('2026-01-01', 3, () => 1)))).toContain('3 contributions on GitHub in the last year')
  })
})

describe('skyline: camera', () => {
  it('keeps the view inside the yaw and pitch limits', () => {
    expect(clampOrbit({ yaw: 9, pitch: 9 })).toEqual({ yaw: YAW_RANGE[1], pitch: PITCH_RANGE[1] })
    expect(clampOrbit({ yaw: -9, pitch: -9 })).toEqual({ yaw: YAW_RANGE[0], pitch: PITCH_RANGE[0] })
    expect(clampOrbit(HOME)).toEqual(HOME)
  })
  it('sways slowly and stays inside the range around the resting view', () => {
    for (let t = 0; t < 120; t += 0.7) {
      const s = swayOffset(t)
      expect(Math.abs(s)).toBeLessThanOrEqual(0.07 + 1e-9)
      expect(clampOrbit({ yaw: HOME.yaw + s, pitch: HOME.pitch }).yaw).toBe(HOME.yaw + s)
    }
  })
  it('fits the grid: farther for a narrower canvas or a wider box', () => {
    const wide = fitDistance(28, 6.5, 22, 2.6)
    expect(fitDistance(28, 6.5, 22, 1.55)).toBeGreaterThan(wide)
    expect(fitDistance(40, 6.5, 22, 2.6)).toBeGreaterThan(wide)
    // at that distance the half-width fits the horizontal field of view
    const halfViewW = wide * Math.tan((22 * Math.PI) / 360) * 2.6
    expect(halfViewW).toBeGreaterThanOrEqual(28 - 1e-9)
  })
  it('uses a taller canvas on phones', () => {
    expect(canvasAspect(360)).toBeLessThan(canvasAspect(1200))
  })
})

describe('skyline: saved view', () => {
  const fake = () => {
    const m = new Map<string, string>()
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }
  it('defaults to 2D', () => {
    expect(readMode(fake())).toBe('2d')
    expect(readMode(null)).toBe('2d')
    expect(readMode(undefined)).toBe('2d')
  })
  it('round-trips the choice', () => {
    const s = fake()
    writeMode(s, '3d')
    expect(s.m.get(MODE_KEY)).toBe('3d')
    expect(readMode(s)).toBe('3d')
    writeMode(s, '2d')
    expect(readMode(s)).toBe('2d')
  })
  it('ignores junk and storage that throws', () => {
    const s = fake()
    s.m.set(MODE_KEY, 'sideways')
    expect(readMode(s)).toBe('2d')
    const boom = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    }
    expect(readMode(boom)).toBe('2d')
    expect(() => writeMode(boom, '3d')).not.toThrow()
  })
})

describe('skyline: page markup', () => {
  it('has a toggle that starts hidden (shown only when WebGL works), unpressed and labelled', () => {
    const btn = indexHtml.match(/<button[^>]*data-contrib-toggle[^>]*>/)?.[0] ?? ''
    expect(btn).toContain('hidden')
    expect(btn).toContain('aria-pressed="false"')
    expect(btn).toContain('aria-label="2D / 3D view"')
    expect(btn).not.toContain('<span')
    expect(indexHtml).not.toMatch(/<figcaption[^>]*>\s*<button/)
    expect(indexHtml).toContain('data-contrib-3d')
  })

  it('page markup stays balanced: every <div> and <figure> is closed', () => {
    for (const tag of ['div', 'figure', 'figcaption', 'section']) {
      const open = indexHtml.match(new RegExp(`<${tag}[\\s>]`, 'g'))?.length ?? 0
      const close = indexHtml.match(new RegExp(`</${tag}>`, 'g'))?.length ?? 0
      expect(close, tag).toBe(open)
    }
  })

  it('each figcaption is the last child of its figure (valid HTML), the toggle sits before it', () => {
    const figures = indexHtml.match(/<figure[\s\S]*?<\/figure>/g) ?? []
    expect(figures.length).toBeGreaterThan(0)
    for (const f of figures) {
      if (!f.includes('<figcaption')) continue
      expect(f.replace(/\s+/g, ' '), f.slice(0, 60)).toMatch(/<\/figcaption> <\/figure>$/)
    }
    const contrib = figures.find((f) => f.includes('data-contrib-toggle')) ?? ''
    expect(contrib.indexOf('data-contrib-toggle')).toBeLessThan(contrib.indexOf('<figcaption'))
  })
})
