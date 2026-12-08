// The nudge needs a DOM to run; these read the source and CSS (vitest's ?raw returns '' for CSS).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const css = read('src/style.css')
const main = read('src/main.ts')
const nudge = read('src/reviews/nudge.ts')
const reviews = read('src/reviews/index.ts')

describe('review nudge wiring', () => {
  it('loads after first paint and never on the Upwork build', () => {
    expect(main).toContain('whenIdle(mountReviewNudge)')
    expect(main).toMatch(/function mountReviewNudge\(\): void \{\s+const host = document\.getElementById\('reviews'\)\s+if \(!host \|\| IS_UPWORK\) return/)
  })
  it('"Write a review" scrolls to the section and opens the form, even before it has mounted', () => {
    expect(main).toContain('rev.openReviewForm()')
    expect(reviews).toMatch(/export function openReviewForm\(\): void \{\s+if \(openForm\) openForm\(\)\s+else pendingOpen = true/)
    expect(reviews).toMatch(/if \(pendingOpen\) \{\s+pendingOpen = false\s+openForm\(\)/)
  })
  it('is a non-modal card: no focus stealing, Escape and a close button dismiss it, user text never involved', () => {
    expect(nudge).not.toContain('.focus(')
    expect(nudge).not.toContain('aria-modal')
    expect(nudge).not.toContain('innerHTML')
    expect(nudge).toContain('escapeDismisses(e.key, e.defaultPrevented')
    expect(nudge).toContain("x.setAttribute('aria-label', 'Close')")
  })
  it('only counts down while the tab is visible', () => {
    expect(nudge).toContain("addEventListener('visibilitychange'")
    expect(nudge).toMatch(/if \(done \|\| timer \|\| document\.hidden\) return/) // behaviour: review-nudge-dom.test.ts
  })
})

describe('review nudge CSS', () => {
  const rule = css.match(/\n\.nudge \{[^}]*\}/)?.[0] ?? ''
  it('is fixed in the corner, below the toast (60) and above the attention overlay (55)', () => {
    expect(rule).toContain('position: fixed')
    expect(rule).toContain('z-index: 58')
  })
  it('stays still with reduced motion and is left out of print', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+\.nudge \{\s+transform: none;\s+transition: none;/)
    expect(css).toMatch(/@media print \{\s+\.nudge \{\s+display: none;/)
  })
  it('the filled button keeps ink text on infrared hover (infrared text on paper fails contrast)', () => {
    expect(css).toMatch(/\.nudge__write:hover \{[^}]*color: var\(--ink\)/)
  })
})
