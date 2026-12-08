import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('Fly-through wiring', () => {
  const idx = read('src/figure/index.ts')
  it('reuses the label layout and reserves the caption card', () => {
    expect(idx).toContain('layoutLabels(L, o, width, height, reservedAll, avoidSeg)')
    expect(idx).toContain('flightRect')
  })
  it('is off during the game and on the SVG fallback', () => {
    expect(idx).toContain("canFly(view.kind === 'webgl', vm.busy)")
    expect(idx).toMatch(/exitFlight\(true\)\s*\n\s*embedSeq\+\+/)
  })
  it('is reachable from the hover card and the keyboard list, and exits on Escape', () => {
    expect(idx).toContain('fig1__card-fly')
    expect(idx).toContain('dataset.fly')
    expect(idx).toContain("e.key === 'Escape'")
  })
  it('moves the camera in the GL view and keeps vertical touch scroll', () => {
    expect(read('src/figure/gl.ts')).toContain('setFlight')
    expect(read('src/figure/figure.css')).toMatch(/\.fig1__plot \{[^}]*touch-action: pan-y/)
  })
})

describe('Fly-through a11y follow-ups', () => {
  const idx = read('src/figure/index.ts')
  it('uses aria-disabled on prev/next and guards the ends in stepFlight', () => {
    expect(idx).not.toContain('flightPrev.disabled')
    expect(idx).toContain("flightPrev.setAttribute('aria-disabled'")
    expect(idx).toMatch(/function stepFlight[\s\S]*flight\.at === 0[\s\S]*return/)
    expect(read('src/figure/figure.css')).toContain("[aria-disabled='true']")
  })
  it('scopes keys to the figure and ends the flight when it leaves the viewport', () => {
    expect(idx).toContain('ownsFlightKey(e.target, document.body, root, [opts.flyButton])') // body, figure or its header button only
    expect(idx).toContain('if (visibleRatio === 0 && flight) exitFlight(true)')
  })
})
