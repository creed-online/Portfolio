import { PAPER_FRAG, TRAIL_FRAG, VERT } from './shaders'
import {
  DEFAULT_LIGHT, TRAIL_FLOOR, TRAIL_LIFE_MS, capDpr, decayFactor, easeTo, fibreHeight, needsFrame, stampStrength, trailSize,
} from './math'

const FIBRE = 256

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader')
  return sh
}

function program(gl: WebGL2RenderingContext, frag: string): WebGLProgram {
  const p = gl.createProgram()!
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT))
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag))
  gl.bindAttribLocation(p, 0, 'aPos')
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
  return p
}

/**
 * The shared paper canvas: a fixed, full-viewport, pointer-events:none WebGL2 canvas that sits
 * *behind* the page content (z-index -1, above only the paper colour). Anything with its own
 * background (the ink footer, figure panels, the portrait frame) hides it; text and rules sit on top.
 * Returns a dispose function, or null if WebGL2 is unavailable.
 */
export function mountPaperGL(doc: Document = document, withTrail = true): (() => void) | null {
  const canvas = doc.createElement('canvas')
  canvas.className = 'paper-gl'
  canvas.setAttribute('aria-hidden', 'true')
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false })
  if (!gl) return null
  let trailProg: WebGLProgram
  let paperProg: WebGLProgram
  try {
    trailProg = program(gl, TRAIL_FRAG)
    paperProg = program(gl, PAPER_FRAG)
  } catch (err) {
    console.warn('paper canvas disabled', err)
    return null
  }

  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  // Fibre height map: generated once, tiles.
  const fibreTex = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, fibreTex)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, FIBRE, FIBRE, 0, gl.RED, gl.UNSIGNED_BYTE, fibreHeight(FIBRE))
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)

  const loc = (p: WebGLProgram, n: string) => gl.getUniformLocation(p, n)
  const U = {
    prev: loc(trailProg, 'uPrev'), css: loc(trailProg, 'uCss'), seg: loc(trailProg, 'uSeg'), decay: loc(trailProg, 'uDecay'),
    floor: loc(trailProg, 'uFloor'), strength: loc(trailProg, 'uStrength'), radius: loc(trailProg, 'uRadius'),
    trail: loc(paperProg, 'uTrail'), fibre: loc(paperProg, 'uFibre'), res: loc(paperProg, 'uRes'), dpr: loc(paperProg, 'uDpr'),
    lamp: loc(paperProg, 'uLamp'), lampOn: loc(paperProg, 'uLampOn'), infrared: loc(paperProg, 'uInfrared'),
  }

  interface Target {
    tex: WebGLTexture
    fbo: WebGLFramebuffer
  }
  let targets: [Target, Target] | null = null
  let cur = 0
  let cssW = 0
  let cssH = 0
  let dpr = 1
  let trailW = 2
  let trailH = 2

  const makeTarget = (w: number, h: number): Target => {
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { tex, fbo }
  }
  const freeTargets = (): void => {
    if (!targets) return
    for (const t of targets) {
      gl.deleteTexture(t.tex)
      gl.deleteFramebuffer(t.fbo)
    }
    targets = null
  }

  const resize = (): void => {
    cssW = window.innerWidth
    cssH = window.innerHeight
    dpr = capDpr(window.devicePixelRatio)
    canvas.width = Math.round(cssW * dpr)
    canvas.height = Math.round(cssH * dpr)
    const ts = trailSize(cssW, cssH)
    trailW = ts.w
    trailH = ts.h
    freeTargets()
    targets = [makeTarget(trailW, trailH), makeTarget(trailW, trailH)]
    cur = 0
  }

  // Pointer state (CSS px, y down) and light easing.
  let px = cssW / 2
  let py = cssH / 2
  let lampX = 0
  let lampY = 0
  const lampOn = 1
  let lampTX = 0
  let lampTY = 0
  let lastX = NaN
  let lastY = NaN
  let lastMoveT = 0
  let pendingStrength = 0
  let seg: [number, number, number, number] | null = null
  let lastStamp = -1e9
  let lastFrame = 0
  let raf = 0
  let hidden = doc.hidden
  let lightSettled = false
  let alive = true

  const schedule = (): void => {
    if (!raf && alive && !hidden) raf = requestAnimationFrame(frame)
  }

  const frame = (t: number): void => {
    raf = 0
    if (!targets) return
    const dtMs = Math.min(64, lastFrame ? t - lastFrame : 16)
    lastFrame = t

    // Light: the lamp glides to the pointer.
    lampX = easeTo(lampX, lampTX, dtMs, 10)
    lampY = easeTo(lampY, lampTY, dtMs, 10)
    lightSettled = Math.abs(lampX - lampTX) + Math.abs(lampY - lampTY) < 0.5

    const trailAlive = withTrail && t - lastStamp < TRAIL_LIFE_MS
    if (trailAlive || seg) {
      const src = targets[cur]
      const dst = targets[1 - cur]
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo)
      gl.viewport(0, 0, trailW, trailH)
      gl.disable(gl.BLEND)
      gl.useProgram(trailProg)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, src.tex)
      gl.uniform1i(U.prev, 0)
      gl.uniform2f(U.css, cssW, cssH)
      const s = seg ?? [-1e4, -1e4, -1e4, -1e4]
      gl.uniform4f(U.seg, s[0], s[1], s[2], s[3])
      gl.uniform1f(U.decay, decayFactor(dtMs))
      gl.uniform1f(U.floor, TRAIL_FLOOR)
      gl.uniform1f(U.strength, seg ? pendingStrength : 0)
      gl.uniform1f(U.radius, 30)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      cur = 1 - cur
      seg = null
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(paperProg)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, targets[cur].tex)
    gl.uniform1i(U.trail, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, fibreTex)
    gl.uniform1i(U.fibre, 1)
    gl.uniform2f(U.res, canvas.width, canvas.height)
    gl.uniform1f(U.dpr, dpr)
    gl.uniform2f(U.lamp, lampX * dpr, (cssH - lampY) * dpr)
    gl.uniform1f(U.lampOn, lampOn)
    gl.uniform3f(U.infrared, 1, 0.18, 0.302)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    if (needsFrame(t, lastStamp, lightSettled)) schedule()
  }

  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return
    const now = e.timeStamp || performance.now()
    px = e.clientX
    py = e.clientY
    lampTX = px
    lampTY = py
    if (withTrail && !Number.isNaN(lastX)) {
      const dist = Math.hypot(px - lastX, py - lastY)
      const k = stampStrength(dist, now - lastMoveT)
      if (k > 0) {
        // Coalesce several moves in one frame into one segment (first start, last end).
        seg = seg ? [seg[0], seg[1], px, cssH - py] : [lastX, cssH - lastY, px, cssH - py]
        pendingStrength = Math.max(pendingStrength * 0.5, k)
        lastStamp = performance.now()
      }
    }
    lastX = px
    lastY = py
    lastMoveT = now
    lightSettled = false
    schedule()
  }
  const onLeave = (): void => {
    lastX = NaN
  }
  const onVis = (): void => {
    hidden = doc.hidden
    if (hidden) {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    } else {
      lastFrame = 0
      lastX = NaN
      schedule()
    }
  }
  // Resize events come in bursts while dragging a window edge: do the work once per frame.
  let resizeRaf = 0
  const onResize = (): void => {
    if (resizeRaf) return
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0
      if (!alive) return
      resize()
      lightSettled = false
      schedule()
    })
  }
  const onLost = (e: Event): void => {
    e.preventDefault()
    dispose()
    doc.documentElement.classList.remove('has-paper-gl')
  }

  const dispose = (): void => {
    alive = false
    if (raf) cancelAnimationFrame(raf)
    if (resizeRaf) cancelAnimationFrame(resizeRaf)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('resize', onResize)
    doc.removeEventListener('visibilitychange', onVis)
    doc.documentElement.removeEventListener('pointerleave', onLeave)
    canvas.removeEventListener('webglcontextlost', onLost)
    canvas.remove()
  }

  resize()
  // Start from the default lamp (up-left) until the pointer shows up.
  lampX = lampTX = cssW / 2 + DEFAULT_LIGHT.x * 400
  lampY = lampTY = cssH / 2 + DEFAULT_LIGHT.y * 400
  doc.body.prepend(canvas)
  doc.documentElement.classList.add('has-paper-gl')
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('resize', onResize, { passive: true })
  doc.addEventListener('visibilitychange', onVis)
  doc.documentElement.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('webglcontextlost', onLost)
  lightSettled = false
  schedule()
  return dispose
}
