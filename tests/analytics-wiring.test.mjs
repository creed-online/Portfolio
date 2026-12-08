// Source-level checks (vitest runs in Node with no DOM).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const main = read('src/main.ts')
const page = read('src/papers/page.ts')
const render = read('src/papers/render.ts')
const links = read('links/main.ts')
const config = read('src/config.ts')
const html = read('index.html')
const css = read('src/style.css')
const idx = read('src/analytics/index.ts')

describe('analytics wiring', () => {
  it('config has the code and the minimum', () => {
    expect(config).toContain("export const GOATCOUNTER = 'varunnn'")
    expect(config).toContain('export const COUNTER_MIN = 1')
  })
  it('main.ts mounts it lazily, at idle, with a dynamic import', () => {
    expect(main).toContain('mountAnalytics()')
    expect(main).toContain('whenIdle(mountReaderCount)')
    expect(main).toMatch(/requestAnimationFrame\(\(\) =>\s+setTimeout/)
    expect(main).toContain("import('./analytics')")
    expect(main).not.toMatch(/^import .* from '\.\/analytics'/m)
  })
  it('every paper page loads the beacon through page.ts, which render.ts includes', () => {
    expect(render).toContain('src="/src/papers/page.ts"')
    expect(page).toContain("import { startAnalytics, trackClicks } from '../analytics'")
    expect(page).toContain('startAnalytics()')
  })
  it('/links counts too', () => expect(links).toContain('startAnalytics()'))
  it('the beacon cannot send on localhost and loads no third-party script', () => {
    expect(read('src/analytics/model.ts')).toContain("'localhost'")
    expect(idx).not.toMatch(/createElement(.script.)/)
    expect(idx).toContain('sendBeacon')
    expect(idx).toContain('new Image()')
  })
  it('the masthead count is hidden by default and replaces nothing for no-JS readers', () => {
    expect(html).toMatch(/<span class="masthead__count" data-reader-count role="img" hidden>/)
    expect(html.indexOf('data-reader-count')).toBeGreaterThan(html.indexOf('</ul>'))
    expect(css).toMatch(/\.masthead__count\[hidden\] \{\s+display: none;/)
    expect(css).toContain('var(--infrared)')
  })
  it('tracked controls carry data-track', () => {
    expect(html).toContain('data-fly-through data-track="fly-through"')
    expect(read('src/visit/print.ts')).toContain("b.setAttribute('data-track'")
    expect(read('src/reviews/nudge.ts')).toContain("write.setAttribute('data-track', 'write-review')")
  })
})

describe('reader count is always visible', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  it('no media query hides it on phones', () => {
    expect(css).not.toMatch(/@media[^{]*\{\s*\.masthead__count \{\s*display: none/)
  })
})
