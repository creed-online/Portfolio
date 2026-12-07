// Structure checks for the print-craft layer (read from disk: vitest's ?raw returns '' for CSS).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const plates = readFileSync(new URL('../src/paper/plates.ts', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')

describe('print craft', () => {
  it('plates are pseudo-elements from data-plate: behind the text, inert, and the DOM text stays single', () => {
    expect(plates).toContain('dataset.plate')
    expect(plates).not.toContain('innerHTML') // no cloned copy of the heading text
    const rule = css.match(/\.has-plate \.plate-word::before \{[^}]*\}/)?.[0] ?? ''
    expect(rule).toContain('content: attr(data-plate)')
    expect(rule).toContain('z-index: -1')
    expect(rule).toContain('pointer-events: none')
    expect(rule).toContain('user-select: none')
    expect(rule).not.toContain('mix-blend-mode') // a blend inside the heading's own stacking context does nothing
  })
  it('a heading that already has a plate is skipped (idempotent mount)', () => {
    expect(plates).toMatch(/classList\.contains\('has-plate'\)/)
  })
  it('off-screen headings are not written to', () => {
    expect(plates).toContain('IntersectionObserver')
    expect(plates).toMatch(/for \(const h of visible\) write\(h\)/)
  })
  it('resize is coalesced into one rAF', () => {
    const gl = readFileSync(new URL('../src/paper/gl.ts', import.meta.url), 'utf8')
    expect(gl).toMatch(/onResize[\s\S]{0,120}requestAnimationFrame/)
    expect(gl).toContain('cancelAnimationFrame(resizeRaf)')
  })
  // Any block for this media query may do it (other features add their own print blocks later in the file).
  const hides = (media) => {
    const bodies = css.replace(/\r\n/g, '\n').split(media).slice(1).map((b) => b.slice(0, b.indexOf('}\n}')))
    return bodies.some(
      (body) => ['.has-plate .plate-word::before', '.paper-gl', 'html::before'].every((s) => body.includes(s)) && body.includes('display: none'),
    )
  }
  it('@media print hides the plates, the canvas and the paper fibre', () => {
    expect(hides('@media print {')).toBe(true)
  })
  it('forced colours hides the plates, the canvas and the paper fibre', () => {
    expect(hides('@media (forced-colors: active)')).toBe(true)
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

describe('paper layer: cleanup', () => {
  const src = (f) => readFileSync(new URL(`../src/paper/${f}`, import.meta.url), 'utf8')
  it('the visibility observer is disconnected by both disposers', () => {
    expect(src('plates.ts')).toContain('io.disconnect()')
    expect(src('plates.ts').match(/stopWatching\(\)/g)?.length).toBe(2)
  })
  it('mountPaper only runs once', () => {
    expect(src('index.ts')).toMatch(/if \(mounted\) return\s+mounted = true/)
  })
})
