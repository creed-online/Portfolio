// Card-tilt controller and input wiring, with every browser dependency injected so it can be
// tested in Node (EventTarget and a fake clock are enough). No DOM, no three.js.

import {
  FLAT, easeTiltInPlace, nextOrientationTarget, pointerLocal, tiltFromPointer, tiltSettled, type PointerLike, type Tilt,
} from './depth'

export interface TiltLoopDeps {
  raf: (cb: (t: number) => void) => number
  caf: (id: number) => void
  now: () => number
  /** Called every frame the tilt changes. */
  apply: (t: Tilt) => void
}

export interface TiltLoop {
  /** Live eased tilt (mutated in place; do not keep a reference across frames). */
  readonly tilt: Tilt
  readonly target: Tilt
  setTarget(t: Tilt): void
  running(): boolean
  dispose(): void
}

/** Eases `tilt` toward the target with one rAF loop that stops when settled. No-ops if disabled. */
export function createTiltLoop(enabled: boolean, deps: TiltLoopDeps): TiltLoop {
  const tilt = { x: 0, y: 0 }
  let target: Tilt = FLAT
  let id = 0
  let last = 0
  let dead = false
  function frame(t: number): void {
    id = 0
    if (dead) return
    easeTiltInPlace(tilt, target, t - last)
    last = t
    const settled = tiltSettled(tilt, target)
    if (settled) {
      tilt.x = target.x
      tilt.y = target.y
    }
    deps.apply(tilt)
    if (!settled) id = deps.raf(frame)
  }
  return {
    tilt,
    get target() {
      return target
    },
    setTarget(t) {
      if (!enabled || dead) return
      target = t
      if (id) return
      last = deps.now()
      id = deps.raf(frame)
    },
    running: () => id !== 0,
    dispose() {
      dead = true
      if (id) deps.caf(id)
      id = 0
    },
  }
}

export interface TiltInputs {
  enabled: boolean
  frame: EventTarget
  win: EventTarget
  signal: AbortSignal
  loop: Pick<TiltLoop, 'setTarget' | 'target'>
  button: unknown
  size: () => { w: number; h: number }
  rectMaths: (e: PointerLike) => { x: number; y: number }
  visible: () => boolean
  angle: () => number
  /** Fine hover pointer present: use the mouse, not the sensor. */
  hoverDevice: boolean
  /** iOS-style permission prompt required: skipped. */
  needsPermission: boolean
}

/** Registers the tilt listeners. Returns how many were added (0 under reduced motion). */
export function bindTilt(o: TiltInputs): number {
  if (!o.enabled) return 0
  const opts = { signal: o.signal }
  let n = 0
  o.frame.addEventListener('pointermove', (ev) => {
    const e = ev as unknown as PointerLike & { pointerType?: string }
    if (e.pointerType === 'touch') return
    const { w, h } = o.size()
    if (!w || !h) return
    const p = pointerLocal(e, o.button, o.rectMaths)
    o.loop.setTarget(tiltFromPointer(p.x / w, p.y / h))
  }, opts)
  o.frame.addEventListener('pointerleave', () => o.loop.setTarget(FLAT), opts)
  n += 2
  if (!o.needsPermission && !o.hoverDevice) {
    o.win.addEventListener('deviceorientation', (ev) => {
      const e = ev as unknown as { beta: number | null; gamma: number | null }
      const next = nextOrientationTarget(o.loop.target, e.beta, e.gamma, o.angle(), o.visible())
      if (next) o.loop.setTarget(next)
    }, opts)
    n++
  }
  return n
}
