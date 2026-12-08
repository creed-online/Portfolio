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

describe('shader / JS depth-cue parity', () => {
  const gl = read('src/figure/gl.ts')
  const orbit = read('src/figure/orbit.ts')
  const num = (name) => Number(orbit.match(new RegExp(`export const ${name} = ([0-9.]+)`))[1])

  it('the shader is built from the same constants depthFade uses', () => {
    expect(gl).toContain('FAR_SCALE.toFixed(3)')
    expect(gl).toContain('FAR_ALPHA.toFixed(3)')
    expect(gl).toMatch(/import \{[^}]*FAR_ALPHA[^}]*FAR_SCALE[^}]*\} from '\.\/orbit'/)
    // 3-decimal GLSL literals keep the constants exact.
    expect(num('FAR_SCALE')).toBe(Number(num('FAR_SCALE').toFixed(3)))
    expect(num('FAR_ALPHA')).toBe(Number(num('FAR_ALPHA').toFixed(3)))
  })

  it('uses the same normalisation and exemptions', () => {
    // GLSL: t = clamp((dist - near) / range, 0, 1), size and alpha lerp to the far values, scaled by amount.
    expect(gl).toContain('clamp((-mv.z - uNear) / range, 0.0, 1.0)')
    expect(gl).toContain('t * uAmount')
    expect(gl).toContain('aHot > 0.5 || aFill > 1.5')
    // JS: same exemption for the hot match and hovered (fill 2) dots.
    expect(gl).toContain('this.hot[i] > 0.5 || fill[i] > 1.5')
  })

  it('the frame loop allocates nothing per item', () => {
    const frame = gl.slice(gl.indexOf('  frame(rotation'), gl.indexOf('  dispose(): void'))
    expect(frame).not.toMatch(/\bnew \w|=> |\.every\(|\.map\(|\.forEach\(|\.\.\./)
    expect(frame).toContain('depthFade(depthNorm(camZ - this.world[i * 3 + 2], near, far), this.depthAmount, fx)')
  })

  it('disposes the box and axes geometry and materials', () => {
    const d = gl.slice(gl.indexOf('  dispose(): void'))
    for (const f of ['boxGeometry', 'axesGeometry', 'boxMaterial', 'axesMaterial']) expect(d).toContain(`this.${f}.dispose()`)
  })
})

describe('Fig. 1 axis labels and button a11y', () => {
  const idx = read('src/figure/index.ts')
  it('attaches UMAP-1 and UMAP-2 to box edges and fades the fixed ones', () => {
    expect(idx).toContain("'UMAP-1 →'")
    expect(idx).toContain("view.edges.x, 'UMAP-1'")
    expect(idx).toContain('axisX.style.opacity = fixed')
  })
  it('uses aria-disabled with a title instead of disabled, and no aria-pressed', () => {
    expect(idx).toContain("setAttribute('aria-disabled', 'true')")
    expect(idx).not.toContain('b.disabled')
    // the flatten button is a plain action (the fly-through toggles, which do use aria-pressed, are separate)
    const flatten = idx.slice(idx.indexOf('function syncFlattenButton'), idx.indexOf('function setMode'))
    expect(flatten).toContain('opts.flattenButton')
    expect(flatten).not.toContain('aria-pressed')
    expect(read('src/figure/mode.ts')).toContain('Finish the game to change the view')
  })
  it('places the UMAP-3 label without reading layout every frame', () => {
    const body = idx.slice(idx.indexOf('function placeAxes'), idx.indexOf('function measureAxes'))
    expect(body).not.toContain('offsetWidth')
    expect(body).not.toContain('offsetHeight')
  })
})

describe('edge label rects are reserved', () => {
  const idx = read('src/figure/index.ts')
  it('reserves UMAP-1/2 rects alongside UMAP-3 and collapses them when hidden', () => {
    expect(idx).toContain('reservedAll = [...reserved, zRect, edgeXRect, edgeYRect, ...youRects, flightRect]')
    expect(idx).toContain('let reservedAll: Rect[] = [zRect, edgeXRect, edgeYRect, ...youRects, flightRect]')
    const body = idx.slice(idx.indexOf('function placeEdge'), idx.indexOf('function placeAxes'))
    expect(body).toContain('rect.w = rect.h = 0')
    expect(body).toContain('rotatedRect(')
    expect(body).not.toContain('offsetWidth')
  })
})
