import { describe, expect, it } from 'vitest'
import { progressToTimestep, scrollToProgress } from '../src/scroll/progress'
import { formatHud } from '../src/ui/hud'

describe('scrollToProgress', () => {
  it('maps linearly between start and end', () => {
    expect(scrollToProgress(0, 0, 1000)).toBe(0)
    expect(scrollToProgress(250, 0, 1000)).toBe(0.25)
    expect(scrollToProgress(1000, 0, 1000)).toBe(1)
  })
  it('clamps outside the range', () => {
    expect(scrollToProgress(-50, 0, 1000)).toBe(0)
    expect(scrollToProgress(5000, 0, 1000)).toBe(1)
    expect(scrollToProgress(100, 200, 400)).toBe(0)
  })
  it('works with an offset start', () => {
    expect(scrollToProgress(300, 200, 400)).toBe(0.5)
  })
  it('handles a degenerate range', () => {
    expect(scrollToProgress(99, 100, 100)).toBe(0)
    expect(scrollToProgress(100, 100, 100)).toBe(1)
  })
})

describe('progressToTimestep / formatHud', () => {
  it('counts down from 1000 to 0', () => {
    expect(progressToTimestep(0)).toBe(1000)
    expect(progressToTimestep(0.5)).toBe(500)
    expect(progressToTimestep(1)).toBe(0)
    expect(progressToTimestep(1.5)).toBe(0)
    expect(progressToTimestep(-1)).toBe(1000)
  })
  it('formats the HUD line', () => {
    expect(formatHud(0, 42)).toBe('t = 1000 · seed 42')
    expect(formatHud(0.9996, 7)).toBe('t = 0 · seed 7')
  })
})
