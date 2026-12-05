import { describe, expect, it } from 'vitest'
import rawDots from '../public/portrait/portrait-dots.json?raw'
import { SCATTER, dotDiameter, makeScatter, parseDots, type DotsFile } from '../src/portrait/dots'
import { HINT, LENS, coverRadius, defaultCentre, lensView, localPoint } from '../src/portrait/lens'
import {
  TIMING,
  TOTAL,
  Timeline,
  crispOpacity,
  dotAlpha,
  dotFly,
  easeOutExpo,
  progressToSeconds,
  statusText,
  ASSEMBLY,
  P_LANDED,
  assembly,
  landedShare,
  meanFly,
  progressForAssembly,
  progressToT,
} from '../src/portrait/timeline'

const file = JSON.parse(rawDots) as DotsFile

describe('parseDots', () => {
  const grid = parseDots(file)

  it('matches the approved grid: 44 columns, 66 rows, 341x519 crop', () => {
    expect(file.cols).toBe(44)
    expect(file.rows).toHaveLength(66)
    expect(file.aspect).toEqual([341, 519])
    expect(grid.aspect).toBeCloseTo(341 / 519, 6)
  })

  it('counts every non-zero cell', () => {
    const nonZero = file.rows.join('').split('').filter((c) => c !== '0').length
    expect(grid.count).toBe(nonZero)
    expect(grid.targets).toHaveLength(grid.count * 2)
    expect(grid.sizes).toHaveLength(grid.count)
  })

  it('puts every dot centre inside the frame (odd rows end exactly on the right edge)', () => {
    for (const v of grid.targets) {
      expect(v).toBeGreaterThan(0)
      expect(v).toBeLessThanOrEqual(1)
    }
    for (const d of grid.sizes) {
      expect(d).toBeGreaterThan(0)
      expect(d).toBeLessThanOrEqual(dotDiameter(15, 44) + 1e-9)
    }
  })

  it('places dots on the staggered grid', () => {
    const g = parseDots({ cols: 4, hr: 2, aspect: [4, 2], rows: ['f000', '0f00'] })
    expect(g.count).toBe(2)
    expect(Array.from(g.targets)).toEqual([0.125, 0.25, 0.5, 0.75])
    expect(g.sizes[0]).toBeCloseTo(1.1 / 4)
    expect(parseDots({ cols: 4, hr: 2, aspect: [4, 2], rows: ['8000', '0000'] }).sizes[0]).toBeCloseTo(
      (8 / 15) * (1.1 / 4),
    )
  })

  it('is deterministic', () => {
    const a = parseDots(file)
    expect(Array.from(a.targets)).toEqual(Array.from(grid.targets))
    expect(Array.from(a.sizes)).toEqual(Array.from(grid.sizes))
  })

  it('rejects a malformed file', () => {
    expect(() => parseDots({ cols: 0, hr: 1, aspect: [1, 1], rows: [] })).toThrow()
  })
})

describe('makeScatter', () => {
  it('is deterministic per seed and differs across seeds', () => {
    const a = makeScatter(500, 3)
    const b = makeScatter(500, 3)
    const c = makeScatter(500, 4)
    expect(Array.from(a.starts)).toEqual(Array.from(b.starts))
    expect(Array.from(a.delays)).toEqual(Array.from(b.delays))
    expect(Array.from(a.starts)).not.toEqual(Array.from(c.starts))
  })

  it('spreads beyond the frame in x/y with depth and delays in range', () => {
    const { starts, delays, phases } = makeScatter(4000, 1)
    let outside = 0
    let near = 0
    let far = 0
    for (let i = 0; i < 4000; i++) {
      const [x, y, z] = [starts[i * 3], starts[i * 3 + 1], starts[i * 3 + 2]]
      for (const v of [x, y]) {
        expect(v).toBeGreaterThanOrEqual(SCATTER.min)
        expect(v).toBeLessThan(SCATTER.max)
      }
      expect(z).toBeGreaterThanOrEqual(SCATTER.zMin)
      expect(z).toBeLessThan(SCATTER.zMax)
      if (x < 0 || x > 1 || y < 0 || y > 1) outside++
      if (z > 0) near++
      else far++
      expect(delays[i]).toBeGreaterThanOrEqual(0)
      expect(delays[i]).toBeLessThan(TIMING.maxDelay)
      expect(phases[i]).toBeLessThan(Math.PI * 2)
    }
    expect(outside).toBeGreaterThan(1000)
    expect(near).toBeGreaterThan(500)
    expect(far).toBeGreaterThan(500)
  })
})

describe('easing and per-dot progress', () => {
  it('ease-out-expo runs 0 -> 1, monotonic, front-loaded', () => {
    expect(easeOutExpo(0)).toBe(0)
    expect(easeOutExpo(1)).toBe(1)
    expect(easeOutExpo(-1)).toBe(0)
    expect(easeOutExpo(2)).toBe(1)
    expect(easeOutExpo(0.3)).toBeGreaterThan(0.85)
    let prev = 0
    for (let t = 0.01; t <= 1; t += 0.01) {
      const v = easeOutExpo(t)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })

  it('maps progress to the mockup timeline', () => {
    expect(TOTAL).toBeCloseTo(3.5)
    expect(progressToSeconds(0.5)).toBeCloseTo(1.75)
    expect(progressToSeconds(2)).toBeCloseTo(TOTAL)
  })

  it('holds each dot until its delay, then lands within 1.9s', () => {
    const delay = 0.6
    expect(dotFly(0.6 / TOTAL, delay)).toBe(0)
    expect(dotFly((delay + TIMING.fly / 2) / TOTAL, delay)).toBeGreaterThan(0.9)
    expect(dotFly((delay + TIMING.fly) / TOTAL, delay)).toBe(1)
    // a later dot is behind an earlier one at the same moment
    expect(dotFly(0.3, 0.8)).toBeLessThan(dotFly(0.3, 0.1))
  })

  it('dots fade out as the crisp image fades in', () => {
    expect(dotAlpha(0, 0.5)).toBeCloseTo(TIMING.dotOpacity)
    expect(dotAlpha(1, 0.89)).toBe(0)
    expect(dotAlpha(1, 0)).toBe(0)
    expect(crispOpacity(0)).toBe(0)
    expect(crispOpacity(TIMING.imgDelay / TOTAL)).toBe(0)
    expect(crispOpacity((TIMING.imgDelay + TIMING.imgFade) / TOTAL)).toBe(1)
    expect(crispOpacity(1)).toBe(1)
    const mid = crispOpacity((TIMING.imgDelay + TIMING.imgFade / 2) / TOTAL)
    expect(mid).toBeCloseTo(0.5)
  })

  it('crisp image is fully in only at p = 1, so scrubbing back shows the dots', () => {
    expect(TIMING.imgDelay + TIMING.imgFade).toBeCloseTo(TOTAL)
    expect(crispOpacity(1)).toBe(1)
    expect(crispOpacity(0.99)).toBeGreaterThan(0.99)
    expect(crispOpacity(0.94)).toBeLessThan(0.9)
    expect(crispOpacity(0.85)).toBeCloseTo(0.5)
    expect(crispOpacity(0.7)).toBe(0)
    expect(crispOpacity(0.5)).toBe(0)
    // monotonic and continuous: no popping while scrubbing either way
    let prev = 0
    for (let i = 0; i <= 1000; i++) {
      const v = crispOpacity(i / 1000)
      expect(v).toBeGreaterThanOrEqual(prev)
      expect(v - prev).toBeLessThan(0.01)
      prev = v
    }
  })
})

describe('Timeline', () => {
  it('runs noise -> assembling -> done', () => {
    const t = new Timeline()
    expect(t.phase).toBe('noise')
    t.play(1000)
    expect(t.phase).toBe('assembling')
    expect(t.tick(1000 + TOTAL * 500)).toBe(true)
    expect(t.progress).toBeCloseTo(0.5)
    expect(t.phase).toBe('assembling')
    t.tick(1000 + TOTAL * 1000 + 50)
    expect(t.progress).toBe(1)
    expect(t.phase).toBe('done')
    expect(t.isPlaying).toBe(false)
    expect(t.tick(99999)).toBe(false)
  })

  it('replays from noise after a short hold', () => {
    const t = new Timeline()
    t.play(0)
    t.tick(TOTAL * 1000)
    expect(t.phase).toBe('done')
    t.replay(10_000)
    expect(t.progress).toBe(0)
    expect(t.phase).toBe('assembling')
    t.tick(10_000 + TIMING.replayHold * 1000 - 1)
    expect(t.progress).toBe(0)
    t.tick(10_000 + TIMING.replayHold * 1000 + TOTAL * 1000)
    expect(t.phase).toBe('done')
  })

  it('setProgress stops autoplay and clamps', () => {
    const t = new Timeline()
    t.play(0)
    t.set(0.4)
    expect(t.isPlaying).toBe(false)
    expect(t.tick(5000)).toBe(false)
    expect(t.progress).toBe(0.4)
    t.set(-1)
    expect(t.phase).toBe('noise')
    t.set(5)
    expect(t.phase).toBe('done')
  })

  it('play resumes from the current progress and does nothing when done', () => {
    const t = new Timeline()
    t.set(0.5)
    t.play(0)
    t.tick(TOTAL * 250)
    expect(t.progress).toBeCloseTo(0.75)
    t.set(1)
    t.play(0)
    expect(t.isPlaying).toBe(false)
  })

  it('formats the caption status', () => {
    expect(statusText(2904, 1000)).toBe('2,904 dots · t = 1000 · noise')
    expect(statusText(2904, 500)).toBe('2,904 dots · t = 500 · denoising')
    expect(statusText(2904, 1)).toBe('2,904 dots · t = 1 · denoising')
    expect(statusText(2904, 0)).toBe('2,904 dots · t = 0 · denoised')
    expect(statusText(null, 0)).toBe('t = 0 · denoised')
  })
})

describe('lens geometry', () => {
  it('converts client coords to layout px, correcting for zoom/scale', () => {
    // frame laid out at 400px, rendered at 0.5x (e.g. transform: scale(.5))
    const rect = { left: 100, top: 50, width: 200 }
    expect(localPoint(150, 100, rect, 400)).toEqual({ x: 100, y: 100 })
    expect(localPoint(100, 50, { ...rect, width: 400 }, 400)).toEqual({ x: 0, y: 0 })
    expect(localPoint(10, 10, { left: 0, top: 0, width: 0 }, 400)).toEqual({ x: 4000, y: 4000 })
  })

  it('radius: 0 idle, 76 hovering, covers the frame when pinned', () => {
    const base = { x: 10, y: 20, hover: false, pinned: false }
    expect(lensView(base, 400, 600).radius).toBe(0)
    const hov = lensView({ ...base, hover: true }, 400, 600)
    expect(hov.radius).toBe(LENS.radius)
    expect(hov.clipPath).toBe('circle(76px at 10.0px 20.0px)')
    const pin = lensView({ ...base, pinned: true }, 400, 600)
    expect(pin.radius).toBe(coverRadius(400, 600))
    expect(pin.radius).toBeGreaterThanOrEqual(Math.hypot(400, 600))
  })

  it('tracks the cursor without a transition, eases otherwise', () => {
    const hov = lensView({ x: 0, y: 0, hover: true, pinned: false }, 400, 600)
    expect(hov.transition).toBe('none')
    expect(hov.ringVisible).toBe(true)
    expect(hov.cursor).toBe('none')
    const pin = lensView({ x: 0, y: 0, hover: true, pinned: true }, 400, 600)
    expect(pin.transition).toBe(LENS.ease)
    expect(pin.ringVisible).toBe(false)
    expect(pin.cursor).toBe('pointer')
    expect(pin.pressed).toBe('true')
    expect(pin.hint).toBe(HINT.pinned)
    const idle = lensView({ x: 0, y: 0, hover: false, pinned: false }, 400, 600)
    expect(idle.transition).toBe(LENS.ease)
    expect(idle.hint).toBe(HINT.idle)
    expect(idle.pressed).toBe('false')
  })

  it('reduced motion: no clip transition', () => {
    expect(lensView({ x: 0, y: 0, hover: false, pinned: true }, 400, 600, true).transition).toBe('none')
  })

  it('keyboard pins on the face', () => {
    expect(defaultCentre(300, 600)).toEqual({ x: 150, y: 200 })
  })
})

describe('assembly (slider scale)', () => {
  it('runs 0 -> 1, continuous and increasing', () => {
    expect(assembly(0)).toBe(0)
    expect(assembly(1)).toBe(1)
    let prev = -1
    for (let i = 0; i <= 2000; i++) {
      const a = assembly(i / 2000)
      // flat only for the first instant, before the earliest sampled delay
      if (i > 10) expect(a).toBeGreaterThan(prev)
      else expect(a).toBeGreaterThanOrEqual(prev)
      if (i) expect(a - prev).toBeLessThan(0.01)
      prev = a
    }
  })

  it('reaches landedAt when the last dot lands, then the cross-fade tail', () => {
    expect(assembly(P_LANDED)).toBeCloseTo(ASSEMBLY.landedAt, 6)
    expect(landedShare(P_LANDED)).toBeCloseTo(1, 6)
    expect(landedShare(P_LANDED - 0.05)).toBeLessThan(1)
    expect(crispOpacity(P_LANDED)).toBeLessThan(0.02) // crisp image only after the dots land
  })

  it('meanFly uses the same easing as the shader', () => {
    expect(meanFly(0)).toBe(0)
    expect(meanFly(1)).toBe(1)
    const p = 0.3
    let sum = 0
    for (let i = 0; i < 64; i++) sum += dotFly(p, ((i + 0.5) / 64) * TIMING.maxDelay)
    expect(meanFly(p)).toBeCloseTo(sum / 64, 10)
  })

  it('progressForAssembly inverts assembly', () => {
    for (const a of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 1]) expect(assembly(progressForAssembly(a))).toBeCloseTo(a, 6)
    expect(progressForAssembly(-1)).toBe(0)
    expect(progressForAssembly(2)).toBe(1)
  })

  it('progressToT reads 1000 at noise, 0 when crisp', () => {
    expect(progressToT(0)).toBe(1000)
    expect(progressToT(1)).toBe(0)
    expect(progressToT(progressForAssembly(0.5))).toBe(500)
  })
})
