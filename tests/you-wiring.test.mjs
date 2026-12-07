import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('You, embedded wiring', () => {
  it('loads transformers.js only through a dynamic import, never from the page or figure core', () => {
    for (const f of ['src/main.ts', 'src/figure/index.ts', 'src/figure/you.ts', 'src/figure/gl.ts']) {
      const src = read(f)
      expect(src).not.toMatch(/from ['"]@huggingface\/transformers['"]/)
      expect(src).not.toMatch(/import ['"]@huggingface/)
    }
    expect(read('src/figure/you-model.ts')).toMatch(/await import\('@huggingface\/transformers'\)/)
    expect(read('src/figure/index.ts')).toMatch(/await import\('\.\/you-model'\)/)
  })
  it('uses the model and pooling the data was built with, and says where text goes', () => {
    const model = read('src/figure/you-model.ts')
    expect(model).toContain("pooling: 'mean'")
    expect(model).toContain('normalize: true')
    expect(model).toContain('never sent anywhere')
    expect(read('src/figure/you.ts')).toContain('Xenova/all-MiniLM-L6-v2')
    expect(read('scripts/embed.py')).toContain('all-MiniLM-L6-v2')
  })
  it('keeps the unused 27 MB onnx wasm out of dist', () => {
    expect(read('vite.config.ts')).toContain('drop-ort-wasm')
  })
  it('hands the caption to the figure and dispatches the visit events', () => {
    expect(read('src/main.ts')).toContain('data-latent-caption')
    const idx = read('src/figure/index.ts')
    expect(idx).toContain('EVENT_EMBED')
    expect(idx).toContain('EVENT_FOCUS')
  })
  it('keeps vertical touch scroll and leaves the overlay out of pointer events', () => {
    const css = read('src/figure/figure.css')
    expect(css).toMatch(/\.fig1__plot \{[^}]*touch-action: pan-y/)
    expect(css).toMatch(/\.fig1__you \{[^}]*pointer-events: none/)
  })
})
