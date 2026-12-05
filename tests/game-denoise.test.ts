import { describe, expect, it } from 'vitest'
import {
  BEST_KEY,
  DURATION_MS,
  MAX_DOTS,
  MIN_DOTS,
  brushInfluence,
  burstVelocities,
  createBestStore,
  desiredDotCount,
  easeStep,
  endLabel,
  mulberry32,
  resultLine,
  sampleTargets,
  scatterPositions,
  signalPercent,
  tAt,
  tProgress,
  type StorageLike,
} from '../src/games/denoise/logic'

/** A w x h RGBA bitmap with opaque pixels where `ink(x, y)` is true. */
function bitmap(w: number, h: number, ink: (x: number, y: number) => boolean): Uint8ClampedArray {
  const a = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink(x, y)) a[(y * w + x) * 4 + 3] = 255
  return a
}

// Two "letters": a bar and a ring.
const W = 400
const H = 160
const glyphs = (x: number, y: number) =>
  (x >= 30 && x < 90 && y >= 20 && y < 140) || ((x - 260) ** 2 + (y - 80) ** 2 <= 60 ** 2 && (x - 260) ** 2 + (y - 80) ** 2 >= 30 ** 2)
const BMP = bitmap(W, H, glyphs)

describe('target sampling', () => {
  it('lands near the desired count', () => {
    for (const want of [600, 900, 1200]) {
      const t = sampleTargets(BMP, W, H, want)
      expect(t.count).toBeGreaterThan(want * 0.85)
      expect(t.count).toBeLessThan(want * 1.15)
      expect(t.xy.length).toBe(t.count * 2)
    }
  })

  it('puts every target inside the bitmap and on an inked pixel', () => {
    const t = sampleTargets(BMP, W, H, 800)
    for (let i = 0; i < t.count; i++) {
      const x = t.xy[i * 2]
      const y = t.xy[i * 2 + 1]
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(W)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThan(H)
      expect(glyphs(Math.floor(x), Math.floor(y))).toBe(true)
    }
  })

  it('is deterministic', () => {
    const a = sampleTargets(BMP, W, H, 700)
    const b = sampleTargets(BMP, W, H, 700)
    expect(a.count).toBe(b.count)
    expect(Array.from(a.xy)).toEqual(Array.from(b.xy))
  })

  it('returns nothing for a blank bitmap', () => {
    const t = sampleTargets(new Uint8ClampedArray(10 * 10 * 4), 10, 10, 600)
    expect(t.count).toBe(0)
  })

  it('scales the dot budget with the name size, within 600-1200', () => {
    expect(desiredDotCount(350, 110)).toBe(MIN_DOTS)
    expect(desiredDotCount(2000, 600)).toBe(MAX_DOTS)
    const mid = desiredDotCount(700, 230)
    expect(mid).toBeGreaterThan(MIN_DOTS)
    expect(mid).toBeLessThan(MAX_DOTS)
  })
})

describe('seeded burst', () => {
  it('is the same for the same seed and differs for another', () => {
    const a = new Float32Array(200)
    const b = new Float32Array(200)
    const c = new Float32Array(200)
    burstVelocities(100, 7, 400, a)
    burstVelocities(100, 7, 400, b)
    burstVelocities(100, 8, 400, c)
    expect(Array.from(a)).toEqual(Array.from(b))
    expect(Array.from(a)).not.toEqual(Array.from(c))
  })

  it('keeps speeds between 35% and 100% of the burst speed', () => {
    const v = new Float32Array(2000)
    burstVelocities(1000, 42, 300, v)
    for (let i = 0; i < 1000; i++) {
      const s = Math.hypot(v[i * 2], v[i * 2 + 1])
      expect(s).toBeGreaterThanOrEqual(300 * 0.35 - 1e-3)
      expect(s).toBeLessThanOrEqual(300 + 1e-3)
    }
  })

  it('scatters statically inside the box (reduced motion)', () => {
    const p = new Float32Array(400)
    scatterPositions(200, 3, 500, 120, p)
    for (let i = 0; i < 200; i++) {
      expect(p[i * 2]).toBeGreaterThanOrEqual(0)
      expect(p[i * 2]).toBeLessThan(500)
      expect(p[i * 2 + 1]).toBeLessThan(120)
    }
  })

  it('mulberry32 stays in [0, 1)', () => {
    const r = mulberry32(1)
    for (let i = 0; i < 1000; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('brush', () => {
  it('pulls fully at the centre, not at all at or outside the radius', () => {
    expect(brushInfluence(0, 0, 60)).toBe(1)
    expect(brushInfluence(60, 0, 60)).toBe(0)
    expect(brushInfluence(50, 50, 60)).toBe(0)
    expect(brushInfluence(0, 0, 0)).toBe(0)
  })

  it('falls off monotonically inside the radius', () => {
    let prev = 1
    for (let d = 5; d < 60; d += 5) {
      const w = brushInfluence(d, 0, 60)
      expect(w).toBeGreaterThan(0)
      expect(w).toBeLessThan(prev)
      prev = w
    }
  })

  it('eases toward the target without overshooting', () => {
    expect(easeStep(100, 0, 10, 0)).toBe(100)
    expect(easeStep(100, 0, 0, 1)).toBe(100)
    const one = easeStep(100, 0, 10, 1 / 60)
    expect(one).toBeLessThan(100)
    expect(one).toBeGreaterThan(0)
    expect(easeStep(100, 0, 10, 5)).toBeCloseTo(0, 5)
    // Two half steps equal one full step (frame-rate independent).
    expect(easeStep(easeStep(100, 0, 10, 0.05), 0, 10, 0.05)).toBeCloseTo(easeStep(100, 0, 10, 0.1), 6)
  })
})

describe('signal %', () => {
  it('counts dots within 2px of their targets', () => {
    const tgt = [0, 0, 10, 10, 20, 20, 30, 30]
    expect(signalPercent([0, 0, 10, 10, 20, 20, 30, 30], tgt, 4)).toBe(100)
    expect(signalPercent([1, 1, 10, 12, 25, 20, 90, 0], tgt, 4)).toBe(50)
    expect(signalPercent([5, 5, 5, 5, 5, 5, 5, 5], tgt, 4)).toBe(0)
    expect(signalPercent([], [], 0)).toBe(0)
  })

  it('rounds to a whole percent', () => {
    expect(signalPercent([0, 0, 5, 5, 5, 5], [0, 0, 0, 0, 0, 0], 3)).toBe(33)
  })
})

describe('t countdown', () => {
  it('maps 0..20s to t = 1000..0', () => {
    expect(DURATION_MS).toBe(20_000)
    expect(tAt(0)).toBe(1000)
    expect(tAt(-5)).toBe(1000)
    expect(tAt(10_000)).toBe(500)
    expect(tAt(11_760)).toBe(412)
    expect(tAt(20_000)).toBe(0)
    expect(tAt(25_000)).toBe(0)
  })

  it('fills the progress bar as t falls', () => {
    expect(tProgress(1000)).toBe(0)
    expect(tProgress(412)).toBeCloseTo(0.588)
    expect(tProgress(0)).toBe(1)
  })
})

describe('result line', () => {
  it('picks the verdict by score', () => {
    expect(resultLine(100)).toBe('clean sample.')
    expect(resultLine(95)).toBe('clean sample.')
    expect(resultLine(94)).toBe("you'd make a decent sampler.")
    expect(resultLine(85)).toBe("you'd make a decent sampler.")
    expect(resultLine(84)).toBe('still a bit noisy.')
    expect(resultLine(60)).toBe('still a bit noisy.')
    expect(resultLine(59)).toBe('pure noise. try again?')
    expect(resultLine(0)).toBe('pure noise. try again?')
  })

  it('formats the end-of-game bar label', () => {
    expect(endLabel(97, 94)).toBe("best 97% · you'd make a decent sampler.")
  })
})

describe('best score', () => {
  const memStorage = (): StorageLike & { data: Map<string, string> } => {
    const data = new Map<string, string>()
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
  }

  it('stores the best under vks.denoise.best and only goes up', () => {
    const s = memStorage()
    const store = createBestStore(() => s)
    expect(store.get()).toBe(0)
    expect(store.record(70)).toEqual({ best: 70, isNew: true })
    expect(s.data.get(BEST_KEY)).toBe('70')
    expect(store.record(60)).toEqual({ best: 70, isNew: false })
    expect(store.record(91)).toEqual({ best: 91, isNew: true })
    expect(createBestStore(() => s).get()).toBe(91)
  })

  it('ignores junk in storage', () => {
    const s = memStorage()
    s.data.set(BEST_KEY, 'lots')
    expect(createBestStore(() => s).get()).toBe(0)
    s.data.set(BEST_KEY, '400')
    expect(createBestStore(() => s).get()).toBe(0)
  })

  it('keeps the best in memory when storage throws', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    const store = createBestStore(() => throwing)
    expect(store.record(80)).toEqual({ best: 80, isNew: true })
    expect(store.record(50)).toEqual({ best: 80, isNew: false })
    expect(store.get()).toBe(80)
  })

  it('keeps the best in memory when getting storage throws or there is none', () => {
    const store = createBestStore(() => {
      throw new Error('denied')
    })
    store.record(66)
    expect(store.get()).toBe(66)
    const none = createBestStore(() => null)
    none.record(12)
    expect(none.get()).toBe(12)
  })
})
