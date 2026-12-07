// Structure checks for the print-craft layer (read from disk: vitest's ?raw returns '' for CSS).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const plates = readFileSync(new URL('../src/paper/plates.ts', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

describe('print craft', () => {
  it('plates are aria-hidden, behind the text, multiplied and never catch the pointer', () => {
    expect(plates).toContain("setAttribute('aria-hidden', 'true')")
    const rule = css.match(/\.has-plate > \.plate \{[^}]*\}/)?.[0] ?? ''
    expect(rule).toContain('z-index: -1')
    expect(rule).toContain('mix-blend-mode: multiply')
    expect(rule).toContain('pointer-events: none')
    expect(rule).toContain('user-select: none')
  })
  it('the hero name is not plated', () => {
    expect(plates.match(/PLATE_SELECTOR = '([^']*)'/)?.[1]).toBe('.display-2, .contact__title')
  })
  it('the canvas is fixed, behind content and ignores the pointer', () => {
    const rule = css.match(/\.paper-gl \{[^}]*\}/)?.[0] ?? ''
    expect(rule).toContain('position: fixed')
    expect(rule).toContain('z-index: -1')
    expect(rule).toContain('pointer-events: none')
  })
  it('the CSS grain fallback gives way to the canvas', () => {
    expect(css).toMatch(/html\.has-paper-gl::before\s*\{\s*display: none/)
  })
  it('the paper layer is lazy: main.ts only dynamic-imports it', () => {
    expect(main).toMatch(/import\('\.\/paper'\)/)
    expect(main).not.toMatch(/from '\.\/paper/)
  })
  it('the layer never touches three.js', () => {
    for (const f of ['gl.ts', 'index.ts', 'plates.ts', 'math.ts', 'shaders.ts']) {
      expect(readFileSync(new URL(`../src/paper/${f}`, import.meta.url), 'utf8')).not.toMatch(/from 'three'/)
    }
  })
})
