// CSS checks for the booking card (vitest's ?raw returns '' for CSS).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const rule = (sel) => css.match(new RegExp(`\\n${sel.replace(/[.:]/g, (c) => '\\' + c)} \\{[^}]*\\}`))?.[0] ?? ''

describe('booking card CSS', () => {
  it('is loud and readable: ink text on an infrared card with a hard ink shadow', () => {
    const cta = rule('.book__cta')
    expect(cta).toContain('background: var(--infrared)')
    expect(cta).toContain('color: var(--ink)')
    expect(cta).toContain('box-shadow: 6px 6px 0 var(--ink)')
  })
  it('the button inside is paper on ink, and the focus ring is ink (infrared would vanish on the card)', () => {
    expect(rule('.book__go')).toMatch(/background: var\(--ink\);\s+color: var\(--paper\)/)
    expect(rule('.book__cta:focus-visible')).toContain('outline: 3px solid var(--ink)')
  })
  it('stacks on phones, keeps still with reduced motion, and stays out of print', () => {
    expect(css).toMatch(/@media \(max-width: 767px\) \{\s+\.book__cta \{\s+grid-template-columns: 1fr;/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s+\.book__cta,[\s\S]*?transform: none;/)
    expect(css).toMatch(/@media print \{\s+\.book \{\s+display: none;/)
  })
})

describe('booking card placement CSS', () => {
  it('on phones the card shares the name\'s order, so it comes right after it (source order)', () => {
    expect(css).toMatch(/\.hero__name \{\s+order: 1;\s+\}[\s\S]{0,200}\.book \{\s+order: 1;/)
  })
  it('the nav pill is filled infrared with ink text, keeping the nav row height (same vertical padding)', () => {
    const pill = css.match(/\n\.masthead__nav a\.masthead__book \{[^}]*\}/)?.[0] ?? ''
    expect(pill).toContain('padding: 10px 12px')
    expect(pill).toContain('background: var(--infrared)')
    expect(pill).toContain('color: var(--ink)')
  })
})
