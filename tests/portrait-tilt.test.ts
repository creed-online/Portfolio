import { describe, expect, it } from 'vitest'
import rawDots from '../public/portrait/portrait-dots.json?raw'
import { parseDots, type DotsFile } from '../src/portrait/dots'
import {
  FLAT, ORIENT_DEADBAND_DEG, TILT, easeTilt, easeTiltInPlace, flySwing, nextOrientationTarget, pointerLocal, project,
  reliefScale, tiltFromOrientation,
} from '../src/portrait/depth'
import { bindTilt, createTiltLoop } from '../src/portrait/tilt'
import { fragmentShader, vertexShader } from '../src/portrait/shaders'

const rad = (d: number) => (d * Math.PI) / 180

describe('landed dots hit their targets (shader mirror)', () => {
  const grid = parseDots(JSON.parse(rawDots) as DotsFile)
  const FOCAL = 2
  it('for p >= 0.7 every dot projects exactly onto its grid target', () => {
    for (const p of [0.7, 0.85, 1]) {
      const rel = reliefScale(p, true)
      const rot = { x: 0, y: flySwing(p, true) }
      for (let i = 0; i < grid.count; i += 7) {
        const tx = grid.targets[i * 2]
        const ty = grid.targets[i * 2 + 1]
        const r = project(tx, ty, grid.depths[i] * rel, rot, grid.aspect, FOCAL)
        expect(Math.abs(r.x - tx)).toBeLessThan(1e-9)
        expect(Math.abs(r.y - ty)).toBeLessThan(1e-9)
        expect(Math.abs(r.scale - 1)).toBeLessThan(1e-9)
      }
    }
  })
  it('the unscaled relief would have missed (regression guard)', () => {
    let worst = 0
    for (let i = 0; i < grid.count; i++) {
      const r = project(grid.targets[i * 2], grid.targets[i * 2 + 1], grid.depths[i], { x: 0, y: 0 }, grid.aspect, FOCAL)
      worst = Math.max(worst, Math.abs(r.scale - 1))
    }
    expect(worst).toBeGreaterThan(0.03)
  })
  it('relief is full at noise, gone from 0.7, and off under reduced motion', () => {
    expect(reliefScale(0, true)).toBe(1)
    expect(reliefScale(0.7, true)).toBe(0)
    expect(reliefScale(1, true)).toBe(0)
    expect(reliefScale(0.2, false)).toBe(0)
  })
  it('shader scales the relief by uRelief', () => {
    expect(vertexShader).toContain('position.z * uRelief')
    expect(fragmentShader).toBeTruthy()
  })
})

describe('pointerLocal', () => {
  const rect = () => ({ x: -1, y: -1 })
  it('uses offsetX/Y when the target is the button', () => {
    const b = {}
    expect(pointerLocal({ target: b, clientX: 5, clientY: 5, offsetX: 10, offsetY: 20 }, b, rect)).toEqual({ x: 10, y: 20 })
  })
  it('falls back to rect maths for other targets or bad offsets', () => {
    const b = {}
    expect(pointerLocal({ target: {}, clientX: 0, clientY: 0, offsetX: 1, offsetY: 1 }, b, rect)).toEqual({ x: -1, y: -1 })
    expect(pointerLocal({ target: b, clientX: 0, clientY: 0, offsetX: NaN, offsetY: 1 }, b, rect)).toEqual({ x: -1, y: -1 })
  })
})

describe('orientation gating', () => {
  it('ignores null / NaN readings and hidden portraits', () => {
    expect(nextOrientationTarget(FLAT, null, null, 0, true)).toBeNull()
    expect(nextOrientationTarget(FLAT, 50, null, 0, true)).toBeNull()
    expect(nextOrientationTarget(FLAT, NaN, 3, 0, true)).toBeNull()
    expect(nextOrientationTarget(FLAT, 50, 20, 0, false)).toBeNull()
  })
  it('deadband: jitter below 0.2 deg keeps the target, bigger moves change it', () => {
    const cur = tiltFromOrientation(TILT.orientRest, 10)
    expect(nextOrientationTarget(cur, TILT.orientRest, 10.1, 0, true)).toBeNull()
    const moved = nextOrientationTarget(cur, TILT.orientRest, 15, 0, true)
    expect(moved).not.toBeNull()
    expect(Math.abs(moved!.y - cur.y)).toBeGreaterThan(rad(ORIENT_DEADBAND_DEG))
  })
  it('landscape swaps the axes', () => {
    const portrait = tiltFromOrientation(TILT.orientRest, 25, 0)
    expect(portrait.y).toBeCloseTo(rad(TILT.maxDeg))
    expect(portrait.x).toBeCloseTo(0)
    const land = tiltFromOrientation(25, 0, 90)
    expect(land.y).toBeCloseTo(rad(TILT.maxDeg))
    expect(tiltFromOrientation(25, 0, 270).y).toBeCloseTo(-rad(TILT.maxDeg))
    expect(tiltFromOrientation(0, 25, 90).x).toBeGreaterThan(0)
    expect(tiltFromOrientation(0, 25, -90).x).toBeCloseTo(tiltFromOrientation(0, 25, 270).x)
  })
})

describe('in-place easing', () => {
  it('mutates and returns the same object; the pure version does not mutate', () => {
    const cur = { x: 0, y: 0 }
    expect(easeTiltInPlace(cur, { x: 1, y: 1 }, 100)).toBe(cur)
    expect(cur.x).toBeGreaterThan(0)
    const before = { x: 0, y: 0 }
    expect(easeTilt(before, { x: 1, y: 1 }, 100)).not.toBe(before)
    expect(before.x).toBe(0)
    expect(Object.isFrozen(FLAT)).toBe(true)
  })
})

function fakeClock() {
  let id = 0
  const q = new Map<number, (t: number) => void>()
  let t = 0
  return {
    raf: (cb: (t: number) => void) => (q.set(++id, cb), id),
    caf: (i: number) => void q.delete(i),
    now: () => t,
    pending: () => q.size,
    step(ms = 16) {
      t += ms
      const run = [...q.entries()]
      q.clear()
      for (const [, cb] of run) cb(t)
    },
  }
}

describe('tilt loop', () => {
  it('settles on the target and stops scheduling', () => {
    const c = fakeClock()
    let applied = 0
    const loop = createTiltLoop(true, { ...c, apply: () => void applied++ })
    loop.setTarget({ x: 0.05, y: -0.05 })
    for (let i = 0; i < 400 && loop.running(); i++) c.step()
    expect(loop.running()).toBe(false)
    expect(loop.tilt).toEqual({ x: 0.05, y: -0.05 })
    expect(c.pending()).toBe(0)
    expect(applied).toBeGreaterThan(3)
  })
  it('does not mutate the shared FLAT target when settling flat', () => {
    const c = fakeClock()
    const loop = createTiltLoop(true, { ...c, apply: () => {} })
    loop.setTarget({ x: 0.1, y: 0.1 })
    for (let i = 0; i < 400 && loop.running(); i++) c.step()
    loop.setTarget(FLAT)
    for (let i = 0; i < 400 && loop.running(); i++) c.step()
    expect(FLAT).toEqual({ x: 0, y: 0 })
    expect(loop.tilt).toEqual({ x: 0, y: 0 })
  })
  it('dispose cancels the pending frame and ignores later targets', () => {
    const c = fakeClock()
    const loop = createTiltLoop(true, { ...c, apply: () => {} })
    loop.setTarget({ x: 0.1, y: 0 })
    expect(c.pending()).toBe(1)
    loop.dispose()
    expect(c.pending()).toBe(0)
    loop.setTarget({ x: 0.1, y: 0 })
    expect(c.pending()).toBe(0)
  })
  it('disabled (reduced motion) never schedules', () => {
    const c = fakeClock()
    const loop = createTiltLoop(false, { ...c, apply: () => {} })
    loop.setTarget({ x: 0.1, y: 0 })
    expect(c.pending()).toBe(0)
    expect(loop.tilt).toEqual({ x: 0, y: 0 })
  })
})

describe('bindTilt', () => {
  function setup(over: Partial<Parameters<typeof bindTilt>[0]> = {}) {
    const frame = new EventTarget()
    const win = new EventTarget()
    const ac = new AbortController()
    const c = fakeClock()
    const loop = createTiltLoop(over.enabled ?? true, { ...c, apply: () => {} })
    const button = {}
    const added: string[] = []
    for (const t of [frame, win]) {
      const orig = t.addEventListener.bind(t)
      t.addEventListener = ((type: string, ...r: unknown[]) => (added.push(type), (orig as (...a: unknown[]) => void)(type, ...r))) as typeof t.addEventListener
    }
    const n = bindTilt({
      enabled: true, frame, win, signal: ac.signal, loop, button, size: () => ({ w: 100, h: 200 }),
      rectMaths: () => ({ x: 50, y: 100 }), visible: () => true, angle: () => 0, hoverDevice: false,
      needsPermission: false, ...over,
    })
    return { frame, win, ac, c, loop, button, n, added }
  }
  const ev = (type: string, props: Record<string, unknown>) => {
    const e = new Event(type)
    for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v })
    return e
  }

  it('reduced motion registers no tilt listeners and never tilts', () => {
    const s = setup({ enabled: false })
    expect(s.n).toBe(0)
    expect(s.added).toEqual([])
    s.frame.dispatchEvent(ev('pointermove', { pointerType: 'mouse', target: s.button, offsetX: 100, offsetY: 0 }))
    expect(s.c.pending()).toBe(0)
  })
  it('pointer over the frame tilts, leave returns flat; touch pointers are ignored', () => {
    const s = setup()
    expect(s.n).toBe(3)
    const e = ev('pointermove', { pointerType: 'mouse', offsetX: 100, offsetY: 200, clientX: 0, clientY: 0, target: s.button })
    s.frame.dispatchEvent(e)
    expect(s.loop.target.y).toBeCloseTo(rad(TILT.maxDeg))
    s.frame.dispatchEvent(ev('pointerleave', {}))
    expect(s.loop.target).toEqual(FLAT)
    s.frame.dispatchEvent(ev('pointermove', { pointerType: 'touch', offsetX: 100, offsetY: 0 }))
    expect(s.loop.target).toEqual(FLAT)
  })
  it('orientation: null readings ignored, hidden ignored, sensor jitter lets the loop settle', () => {
    let vis = true
    const s = setup({ visible: () => vis })
    s.win.dispatchEvent(ev('deviceorientation', { beta: null, gamma: null }))
    expect(s.c.pending()).toBe(0)
    vis = false
    s.win.dispatchEvent(ev('deviceorientation', { beta: 50, gamma: 20 }))
    expect(s.c.pending()).toBe(0)
    vis = true
    s.win.dispatchEvent(ev('deviceorientation', { beta: 50, gamma: 20 }))
    for (let i = 0; i < 400 && s.loop.running(); i++) {
      s.c.step()
      // jitter of +-0.05 deg each frame must not retarget
      s.win.dispatchEvent(ev('deviceorientation', { beta: 50, gamma: 20 + (i % 2 ? 0.05 : -0.05) }))
    }
    expect(s.loop.running()).toBe(false)
  })
  it('no orientation listener on hover devices or when a permission prompt is required', () => {
    expect(setup({ hoverDevice: true }).n).toBe(2)
    expect(setup({ needsPermission: true }).n).toBe(2)
  })
  it('aborting the signal removes the listeners', () => {
    const s = setup()
    s.ac.abort()
    s.frame.dispatchEvent(ev('pointerleave', {}))
    s.frame.dispatchEvent(ev('pointermove', { pointerType: 'mouse', offsetX: 100, offsetY: 0 }))
    expect(s.c.pending()).toBe(0)
  })
})
