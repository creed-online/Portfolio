import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { FLY_LABEL, ownsFlightKey, tourButton, tourStart } from '../src/figure/flight'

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
    expect(tourButton(true, false, false)).toEqual({ hidden: false, label: FLY_LABEL, disabled: false })
    expect(tourButton(true, false, true)).toEqual({ hidden: false, label: 'End fly-through', disabled: false })
    expect(tourButton(true, true, false)).toMatchObject({ hidden: false, disabled: true })
  })

  it('sits in the Fig. 1 header next to Play and Flatten, hidden until the figure enables it', () => {
    const btn = indexHtml.match(/<button[^>]*data-fly-through[\s\S]*?<\/button>/)?.[0] ?? ''
    expect(btn).toMatch(/<button[^>]*hidden/)
    // the name is the words only: no aria-pressed on a button whose label swaps, and the plane is hidden
    expect(btn).not.toContain('aria-pressed')
    expect(btn).toMatch(/<span aria-hidden="true">&#x2708;&#xFE0E; <\/span>/)
    expect(btn).toContain('<span data-fly-label>Fly through</span>')
    const play = indexHtml.indexOf('data-play-nn')
    const fly = indexHtml.indexOf('data-fly-through')
    const flat = indexHtml.indexOf('data-flatten-3d')
    expect(play).toBeLessThan(fly)
    expect(fly).toBeLessThan(flat)
  })
})

describe('flight shortcuts (Escape, arrows) work from the header button', () => {
  const body = { id: 'body' }
  const inside = { id: 'canvas' }
  const header = { id: 'fly-button' }
  const elsewhere = { id: 'nav link' }
  const root = { contains: (n: unknown) => n === inside }
  it('acts on the page body, inside the figure and on the header button', () => {
    expect(ownsFlightKey(body, body, root, [header])).toBe(true)
    expect(ownsFlightKey(inside, body, root, [header])).toBe(true)
    expect(ownsFlightKey(header, body, root, [header])).toBe(true)
    expect(ownsFlightKey(null, body, root)).toBe(true)
  })
  it('leaves other controls on the page alone', () => {
    expect(ownsFlightKey(elsewhere, body, root, [header])).toBe(false)
    expect(ownsFlightKey(header, body, root, [])).toBe(false)
  })
})
