import { describe, expect, it } from 'vitest'
import {
  BIG_STEP,
  STEP,
  T_MAX,
  clampT,
  keyStep,
  pointerToT,
  progressToPos,
  progressToT,
  tToPos,
  tToProgress,
  thumbText,
  valueText,
} from '../src/hero/scale'
import { assembly, landedShare, meanFly } from '../src/portrait/timeline'

describe('t <-> progress', () => {
  it('maps t = 1000 to noise (0) and t = 0 to signal (1)', () => {
    expect(tToProgress(1000)).toBe(0)
    expect(tToProgress(0)).toBe(1)
    expect(progressToT(0)).toBe(1000)
    expect(progressToT(1)).toBe(0)
    expect(tToPos(1000)).toBe(0)
    expect(tToPos(0)).toBe(1)
    expect(tToPos(640)).toBeCloseTo(0.36)
  })

  it('is monotonic: less t, more progress', () => {
    let prev = -1
    for (let t = 1000; t >= 0; t -= 10) {
      const p = tToProgress(t)
      expect(p).toBeGreaterThan(prev)
      prev = p
    }
  })

  it('round-trips and clamps', () => {
    for (const t of [0, 1, 50, 499, 500, 640, 999, 1000]) expect(progressToT(tToProgress(t))).toBe(t)
    for (const t of [0, 250, 500, 750, 1000]) expect(progressToPos(tToProgress(t))).toBeCloseTo(tToPos(t), 6)
    expect(tToProgress(-50)).toBe(1)
    expect(tToProgress(5000)).toBe(0)
    expect(progressToT(-1)).toBe(T_MAX)
    expect(progressToT(2)).toBe(0)
    expect(clampT(1234.4)).toBe(1000)
    expect(clampT(-3)).toBe(0)
    expect(clampT(12.6)).toBe(13)
  })

  it('t = 500 is a half-formed face: most dots gathered, about half landed exactly', () => {
    const p = tToProgress(500)
    expect(assembly(p)).toBeCloseTo(0.5, 6)
    expect(meanFly(p)).toBeGreaterThan(0.95) // mean distance to target almost gone
    expect(landedShare(p)).toBeGreaterThan(0.3)
    expect(landedShare(p)).toBeLessThan(0.5)
    // raw progress 0.5 would show barely any landed dots
    expect(landedShare(0.5)).toBeLessThan(landedShare(p) / 2)
  })
})

describe('pointerToT', () => {
  const track = { left: 100, width: 600 }
  const thumbW = 100 // centre travels 150..650

  it('left end is noise, right end is signal, middle is 500', () => {
    expect(pointerToT(150, track, thumbW)).toBe(1000)
    expect(pointerToT(650, track, thumbW)).toBe(0)
    expect(pointerToT(400, track, thumbW)).toBe(500)
  })

  it('clamps outside the travel', () => {
    expect(pointerToT(0, track, thumbW)).toBe(1000)
    expect(pointerToT(120, track, thumbW)).toBe(1000)
    expect(pointerToT(690, track, thumbW)).toBe(0)
    expect(pointerToT(5000, track, thumbW)).toBe(0)
  })

  it('snaps to 10 by default, or not at all', () => {
    // pos = (330 - 150) / 500 = 0.36 -> t = 640; nudge it off the grid
    expect(pointerToT(331, track, thumbW)).toBe(640)
    expect(pointerToT(331, track, thumbW, 0, 0)).toBe(638)
  })

  it('subtracts the grab offset so the chip does not jump', () => {
    expect(pointerToT(420, track, thumbW, 20)).toBe(pointerToT(400, track, thumbW))
  })

  it('degenerate track: middle', () => {
    expect(pointerToT(10, { left: 0, width: 80 }, 100)).toBe(500)
    expect(pointerToT(10, { left: 0, width: 0 }, 0)).toBe(500)
  })
})

describe('keyStep', () => {
  it('arrows follow the line: left = more noise, right = more signal', () => {
    expect(keyStep('ArrowLeft', false, 500)).toBe(500 + STEP)
    expect(keyStep('ArrowRight', false, 500)).toBe(500 - STEP)
    expect(keyStep('ArrowUp', false, 500)).toBe(550)
    expect(keyStep('ArrowDown', false, 500)).toBe(450)
  })

  it('shift and page keys take big steps', () => {
    expect(keyStep('ArrowLeft', true, 500)).toBe(500 + BIG_STEP)
    expect(keyStep('ArrowRight', true, 500)).toBe(500 - BIG_STEP)
    expect(keyStep('PageUp', false, 500)).toBe(700)
    expect(keyStep('PageDown', false, 500)).toBe(300)
  })

  it('Home / End jump to the ends of the line', () => {
    expect(keyStep('Home', false, 300)).toBe(1000)
    expect(keyStep('End', false, 300)).toBe(0)
  })

  it('clamps and ignores other keys', () => {
    expect(keyStep('ArrowLeft', true, 950)).toBe(1000)
    expect(keyStep('ArrowRight', false, 20)).toBe(0)
    expect(keyStep('PageDown', false, 100)).toBe(0)
    expect(keyStep('Enter', false, 500)).toBeNull()
    expect(keyStep('a', false, 500)).toBeNull()
  })
})

describe('labels', () => {
  it('aria-valuetext names the side', () => {
    expect(valueText(640)).toBe('t = 640, noise')
    expect(valueText(1000)).toBe('t = 1000, noise')
    expect(valueText(500)).toBe('t = 500, noise')
    expect(valueText(499)).toBe('t = 499, signal')
    expect(valueText(0)).toBe('t = 0, signal')
  })

  it('the chip shows t, and the original tag at either end', () => {
    expect(thumbText(640)).toBe('t = 640')
    expect(thumbText(10)).toBe('t = 10')
    expect(thumbText(0)).toBe('noise → signal')
    expect(thumbText(1000)).toBe('noise → signal')
  })
})
