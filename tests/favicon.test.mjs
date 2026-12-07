import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const png = (p) => readFileSync(new URL(`../${p}`, import.meta.url))
const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)]
const pages = ['index.html', 'links/index.html', ...['spok1', 'argoes', 'hireturant', 'corp-project-manager', 'raksh-india-portal'].map((s) => `work/${s}/index.html`)]

describe('favicon', () => {
  it('is the site mark in the theme colours (ink, paper, infrared), not the Vite default', () => {
    const svg = read('public/favicon.svg')
    for (const c of ['#121212', '#efece6', '#ff2e4d']) expect(svg).toContain(c)
    expect(svg).not.toMatch(/vite|#bd34fe|#41d1ff/i)
  })

  it('ships PNG fallbacks at the right sizes', () => {
    expect(pngSize(png('public/favicon-32.png'))).toEqual([32, 32])
    expect(pngSize(png('public/apple-touch-icon.png'))).toEqual([180, 180])
  })

  it('every page links all three icons', () => {
    for (const p of pages) {
      expect(existsSync(new URL(`../${p}`, import.meta.url)), p).toBe(true)
      const html = read(p)
      expect(html, p).toContain('href="/favicon.svg"')
      expect(html, p).toContain('href="/favicon-32.png"')
      expect(html, p).toContain('rel="apple-touch-icon" href="/apple-touch-icon.png"')
    }
  })
})
