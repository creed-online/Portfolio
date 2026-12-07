import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('Fig. 1 3D wiring', () => {
  it('has a Flatten button styled like Play, hidden until the figure mounts', () => {
    const html = read('index.html')
    const btn = html.match(/<button[^>]*data-flatten-3d[^>]*>[^<]*<\/button>/)
    expect(btn).not.toBeNull()
    expect(btn[0]).toContain('class="play-nn"')
    expect(btn[0]).toContain('hidden')
    expect(btn[0]).toContain('Flatten to 2D')
    expect(html.indexOf('data-play-nn')).toBeLessThan(html.indexOf('data-flatten-3d'))
  })

  it('hands the button to the figure', () => {
    expect(read('src/main.ts')).toContain('flattenButton')
  })

  it('keeps vertical page scroll on touch and adds the UMAP-3 axis', () => {
    const css = read('src/figure/figure.css')
    expect(css).toMatch(/\.fig1__plot \{[^}]*touch-action: pan-y/)
    expect(css).toContain('.fig1__axis--z')
    expect(css).toContain('var(--fade, 1)')
    expect(read('src/figure/index.ts')).toContain("'UMAP-3'")
  })

  it('labels the toggle both ways', () => {
    const src = read('src/figure/index.ts')
    expect(src).toContain('Flatten to 2D')
    expect(src).toContain('Back to 3D')
  })
})
