import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { FLY_LABEL, tourButton, tourStart } from '../src/figure/flight'

describe('header Fly through button', () => {
  it('starts the tour at the first project in data order', () => {
    expect(tourStart([{ kind: 'skill' }, { kind: 'project' }, { kind: 'project' }] as never)).toBe(1)
    expect(tourStart([{ kind: 'skill' }, { kind: 'tool' }] as never)).toBe(0)
    expect(tourStart([])).toBe(-1)
  })

  it('is hidden without WebGL (the SVG fallback cannot fly)', () => {
    expect(tourButton(false, false, false).hidden).toBe(true)
  })

  it('offers the tour, then ending it, and is disabled (not hidden) during a game', () => {
    const idle = tourButton(true, false, false)
    expect(idle).toMatchObject({ hidden: false, pressed: false, disabled: false })
    expect(idle.label).toContain(FLY_LABEL)
    expect(tourButton(true, false, true)).toMatchObject({ hidden: false, pressed: true, label: 'End fly-through' })
    expect(tourButton(true, true, false)).toMatchObject({ hidden: false, disabled: true })
  })

  it('sits in the Fig. 1 header next to Play and Flatten, hidden until the figure enables it', () => {
    const btn = indexHtml.match(/<button[^>]*data-fly-through[^>]*>[^<]*<\/button>/)?.[0] ?? ''
    expect(btn).toContain('hidden')
    expect(btn).toContain('aria-pressed="false"')
    expect(btn).toContain('Fly through')
    const play = indexHtml.indexOf('data-play-nn')
    const fly = indexHtml.indexOf('data-fly-through')
    const flat = indexHtml.indexOf('data-flatten-3d')
    expect(play).toBeLessThan(fly)
    expect(fly).toBeLessThan(flat)
  })
})
