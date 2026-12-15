// CSS checks for the scroll reveals and small touches (read from disk: vitest's ?raw returns '' for CSS).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')

describe('scroll reveal CSS', () => {
  it('hides nothing unless JS opted in (every hidden state sits under .has-reveal)', () => {
    const rules = css.match(/[^{}]*\{[^}]*opacity:\s*0;/g) ?? []
    const revealRules = rules.filter((r) => /reveal|work__item/.test(r.split('{')[0]))
    expect(revealRules.length).toBeGreaterThan(0)
    for (const r of revealRules) expect(r.split('{')[0]).toContain('.has-reveal')
  })

  it('the reduced-motion block still turns transitions off', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*transition-duration: 0\.01ms !important/)
  })
})

describe('small touches CSS', () => {
  it('selection and the focus ring use infrared', () => {
    expect(css).toMatch(/::selection\s*\{[^}]*background:\s*var\(--infrared\)/)
    expect(css).toMatch(/\n:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--infrared\)/)
  })

  it('work rows keep their dividers inside the page margins', () => {
    const row = css.match(/\n\.work__row \{[^}]*\}/)?.[0] ?? ''
    const item = css.match(/\n\.work__item \{[^}]*\}/)?.[0] ?? ''
    expect(row).not.toContain('border-bottom')
    expect(item).toContain('border-bottom: 1px solid var(--ink)')
  })

  it('the toast is announced and never blocks clicks', () => {
    const toast = css.match(/\n\.toast \{[^}]*\}/)?.[0] ?? ''
    expect(toast).toContain('pointer-events: none')
    expect(toast).toContain('position: fixed')
  })
})

describe('review fixes', () => {
  it('the work-row focus ring stays ink (infrared on row-hover is under 3:1)', () => {
    expect(css).toMatch(/\.work__row:focus-visible \{[^}]*outline-color: var\(--ink\)/)
  })
  it('mobile nav focus ring sits inside the clipping scroller', () => {
    expect(css).toMatch(/\.masthead__nav a:focus-visible \{[^}]*outline-offset: -2px/)
  })
  it('print shows every revealed section', () => {
    // every print block in the file (features add their own), CRLF-safe
    const print = (css.replace(/\r\n/g, '\n').match(/@media print \{[\s\S]*?\n\}/g) ?? []).join('\n')
    // Every selector that hides something must appear, verbatim, in the print block (same specificity, later wins).
    for (const sel of ['.has-reveal .reveal', '.has-reveal .work__list.reveal .work__item']) {
      expect(css).toContain(`${sel} {`)
      expect(print).toContain(sel)
    }
    expect(print).toContain('opacity: 1')
  })
})
