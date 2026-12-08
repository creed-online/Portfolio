// Wiring checks for the header Fly through button (index.ts needs a DOM to run; read the source).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const fig = readFileSync(new URL('../src/figure/index.ts', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

describe('header Fly through wiring', () => {
  it('main.ts hands the button to the figure', () => {
    expect(main).toContain("flyButton: document.querySelector<HTMLButtonElement>('[data-fly-through]')")
  })
  it('the click listener is added and removed on dispose', () => {
    expect(fig).toContain("opts.flyButton?.addEventListener('click', onFlyClick)")
    expect(fig).toContain("opts.flyButton?.removeEventListener('click', onFlyClick)")
  })
  it('the button state follows every mode change, the start and the exit of a flight', () => {
    expect(fig).toMatch(/function syncFlattenButton\(\): void \{\s+syncFlyButton\(\)/)
    const start = fig.slice(fig.indexOf('function startFlight'), fig.indexOf('function removeSearchForFlight'))
    expect(start).toContain('syncFlyButton()')
    const exit = fig.slice(fig.indexOf('function exitFlight'))
    expect(exit.slice(0, 600)).toContain('syncFlyButton')
  })
  it('a header tour auto-advances, except with reduced motion', () => {
    const click = fig.slice(fig.indexOf('function onFlyClick'), fig.indexOf('function syncFlattenButton'))
    expect(click).toContain('startFlight(tourStart(items))')
    expect(click).toMatch(/if \(flight && !reduced\)[\s\S]*flight\.auto = true/)
    expect(click).toContain('vm.busy')
  })
  it('Escape and arrows are routed through ownsFlightKey with the header button as a figure control', () => {
    expect(fig).toContain('ownsFlightKey(e.target, document.body, root, [opts.flyButton])')
  })
  it('a click during the exit animation drops the old flight before starting over', () => {
    const start = fig.slice(fig.indexOf('function startFlight'), fig.indexOf('function removeSearchForFlight'))
    expect(start).toMatch(/if \(flight\?\.exiting\) \{[\s\S]*?flight = null[\s\S]*?view\.setFlight\(null\)/)
  })
})
