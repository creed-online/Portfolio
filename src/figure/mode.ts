/**
 * Fig. 1's 3D / flat state machine, with no DOM: the orbit pose, the flatten animation,
 * inertia, the game forcing the flat map, and what the page's toggle button should show.
 * index.ts owns one and reads/writes its fields in place; tests drive it with plain numbers.
 */
import {
  flattenPose,
  FLATTEN_S,
  inertiaStep,
  MAX_PITCH_3D,
  nearestTurn,
  orbitDrag,
  orbitToward,
  POSE_3D,
  releaseVelocity,
  trackVelocity,
  type Pose,
} from './orbit'
import { damp, DRAG_RAD_PER_PX, dragRotation, rotationToward, type Rotation } from './rotation'

export const ROTATE_LAMBDA = 9
export const FLATTEN_LABEL = 'Flatten to 2D'
export const UNFLATTEN_LABEL = 'Back to 3D'
export const BUSY_TITLE = 'Finish the game to change the view'
const TAU = Math.PI * 2

export interface Anim {
  from: Pose
  to: Pose
  elapsed: number
}

export interface ButtonState {
  hidden: boolean
  label: string
  /** True while a game loads or runs: the button stays focusable (aria-disabled) and explains itself. */
  disabled: boolean
  title: string
}

export class ViewMode {
  /** The mode the visitor asked for; `depth` (1 = 3D .. 0 = flat) is what is on screen. */
  is3D: boolean
  depth: number
  anim: Anim | null = null
  readonly cur: Rotation = { yaw: 0, pitch: 0 }
  readonly target: Rotation = { yaw: 0, pitch: 0 }
  /** Angular velocity after a release (rad/s). */
  readonly spin = { yaw: 0, pitch: 0 }
  webgl: boolean
  gameLoading = false
  gameRunning = false
  /** Was the figure 3D when the game started (so leaving the game can bring the depth back)? */
  restore3D = false
  private readonly animPose: Pose = { yaw: 0, pitch: 0, depth: 0 }
  private readonly stepOut = { angle: 0, vel: 0 }
  private lastMoveAt = 0

  readonly reduced: boolean

  constructor(webgl: boolean, reduced: boolean) {
    this.reduced = reduced
    this.webgl = webgl
    this.is3D = webgl
    this.depth = webgl ? 1 : 0
    if (webgl) this.home(this.cur, this.target)
  }

  get busy(): boolean {
    return this.gameLoading || this.gameRunning
  }

  /** Free orbit (unlimited yaw, ±60° pitch) while 3D and settled; the flat map keeps ±35° / ±20°. */
  get freeOrbit(): boolean {
    return this.is3D && !this.anim
  }

  get spinning(): boolean {
    return this.spin.yaw !== 0 || this.spin.pitch !== 0
  }

  /** True while something still needs frames: following the target, animating or coasting. */
  get moving(): boolean {
    return (
      Math.abs(this.cur.yaw - this.target.yaw) > 1e-4 ||
      Math.abs(this.cur.pitch - this.target.pitch) > 1e-4 ||
      this.anim !== null ||
      this.spinning
    )
  }

  private home(...out: Rotation[]): void {
    const yaw = this.is3D ? POSE_3D.yaw : 0
    const pitch = this.is3D ? POSE_3D.pitch : 0
    for (const r of out) {
      r.yaw = yaw
      r.pitch = pitch
    }
  }

  /** Switch to 3D (true) or the flat map (false): eased over FLATTEN_S, snapped for reduced motion. Returns whether it changed. */
  setMode(next3D: boolean): boolean {
    if (!this.webgl || next3D === this.is3D) return false
    this.is3D = next3D
    this.spin.yaw = this.spin.pitch = 0
    const from: Pose = { yaw: this.cur.yaw, pitch: this.cur.pitch, depth: this.depth }
    const to: Pose = next3D
      ? { yaw: POSE_3D.yaw, pitch: POSE_3D.pitch, depth: 1 }
      : { yaw: nearestTurn(this.cur.yaw), pitch: 0, depth: 0 }
    this.anim = { from, to, elapsed: 0 }
    if (this.reduced) this.finishAnim()
    return true
  }

  finishAnim(): void {
    const a = this.anim
    if (!a) return
    this.cur.yaw = this.target.yaw = a.to.yaw
    this.cur.pitch = this.target.pitch = a.to.pitch
    this.depth = a.to.depth
    this.anim = null
    // A flat map is limited to ±35°: drop the whole turns the flatten animation unwound.
    const turns = nearestTurn(this.cur.yaw)
    this.cur.yaw -= turns
    this.target.yaw -= turns
  }

  /** Advance one frame: the flatten animation, or inertia plus damping towards the target. */
  step(dt: number, dragging: boolean): void {
    const { cur, target, spin } = this
    if (this.reduced) {
      cur.yaw = target.yaw
      cur.pitch = target.pitch
    } else if (this.anim) {
      this.anim.elapsed += dt
      flattenPose(this.anim.from, this.anim.to, this.anim.elapsed, FLATTEN_S, this.animPose)
      cur.yaw = target.yaw = this.animPose.yaw
      cur.pitch = target.pitch = this.animPose.pitch
      this.depth = this.animPose.depth
      if (this.anim.elapsed >= FLATTEN_S) this.finishAnim()
    } else {
      if (this.spinning && !dragging) {
        inertiaStep(target.yaw, spin.yaw, dt, this.stepOut)
        target.yaw = this.stepOut.angle
        spin.yaw = this.stepOut.vel
        inertiaStep(target.pitch, spin.pitch, dt, this.stepOut)
        target.pitch = this.stepOut.angle
        spin.pitch = this.stepOut.vel
        if (Math.abs(target.pitch) >= MAX_PITCH_3D) {
          target.pitch = Math.sign(target.pitch) * MAX_PITCH_3D
          spin.pitch = 0
        }
      }
      cur.yaw = damp(cur.yaw, target.yaw, ROTATE_LAMBDA, dt)
      cur.pitch = damp(cur.pitch, target.pitch, ROTATE_LAMBDA, dt)
    }
    if (!dragging && Math.abs(cur.yaw) > TAU) {
      // Keep yaw bounded after many spins (the picture is identical).
      const k = Math.round(cur.yaw / TAU) * TAU
      cur.yaw -= k
      target.yaw -= k
      if (this.anim) {
        this.anim.from.yaw -= k
        this.anim.to.yaw -= k
      }
    }
  }

  /** Pointer down: grabbing the cloud stops it. */
  grab(timeStamp: number): void {
    this.spin.yaw = this.spin.pitch = 0
    this.lastMoveAt = timeStamp
  }

  /** Drag from `start` by (dx, dy) px; free orbit while 3D, the old clamped tilt when flat. */
  dragTo(start: Rotation, dx: number, dy: number, timeStamp: number): void {
    const { target, spin } = this
    if (this.freeOrbit) {
      const py = target.yaw
      const pp = target.pitch
      orbitDrag(start, dx, dy, DRAG_RAD_PER_PX, target)
      const dtS = (timeStamp - this.lastMoveAt) / 1000
      spin.yaw = trackVelocity(spin.yaw, target.yaw - py, dtS)
      spin.pitch = trackVelocity(spin.pitch, target.pitch - pp, dtS)
      this.lastMoveAt = timeStamp
    } else {
      dragRotation(start, dx, dy, target)
    }
  }

  /** Pointer up: coast on the drag's velocity (never when reduced, paused, flat or not a drag). */
  release(wasDrag: boolean, timeStamp: number): void {
    const since = timeStamp - this.lastMoveAt
    const free = this.freeOrbit && wasDrag
    this.spin.yaw = free ? releaseVelocity(this.spin.yaw, since, this.reduced) : 0
    this.spin.pitch = free ? releaseVelocity(this.spin.pitch, since, this.reduced) : 0
  }

  /** Turn the cloud towards the item at group-local `p` (shortest way round in 3D, clamped when flat). */
  frameTo(p: readonly number[]): void {
    this.spin.yaw = this.spin.pitch = 0
    const a = this.anim
    const out = a ? this.animPose : this.target
    if (this.is3D) orbitToward(p, a ? a.to.yaw : this.target.yaw, out)
    else {
      rotationToward(p, out)
      // The flat map stays within ±35°, but the animation may be unwinding whole turns.
      if (a) out.yaw += nearestTurn(a.to.yaw)
    }
    if (a) {
      a.to.yaw = this.animPose.yaw
      a.to.pitch = this.animPose.pitch
    }
    if (this.reduced) {
      this.finishAnim()
      this.cur.yaw = this.target.yaw
      this.cur.pitch = this.target.pitch
    }
  }

  /** Back to the home pose of the current mode (Escape), by the shortest way round. */
  resetView(): void {
    const { target, cur } = this
    this.spin.yaw = this.spin.pitch = 0
    const home: Rotation = { yaw: 0, pitch: 0 }
    this.home(home)
    if (this.anim) {
      this.anim.to.yaw = home.yaw
      this.anim.to.pitch = home.pitch
      return
    }
    target.yaw = home.yaw + nearestTurn(target.yaw)
    target.pitch = home.pitch
    if (this.reduced) {
      cur.yaw = target.yaw
      cur.pitch = target.pitch
    }
  }

  /** The visitor's toggle click. Ignored while a game loads or runs. */
  toggle(): boolean {
    if (this.busy) return false
    return this.setMode(!this.is3D)
  }

  // ---- game ----
  beginGameLoad(): void {
    this.gameLoading = true
  }

  gameLoadFailed(): void {
    this.gameLoading = false
  }

  /** The game started: it plays on the flat map; leaving restores the depth. */
  gameStarted(): void {
    this.gameLoading = false
    this.gameRunning = true
    this.restore3D = this.is3D
    if (this.is3D) this.setMode(false)
  }

  /** The game ended (exit, search, focus): front view again, and back to 3D if it was 3D before. */
  gameEnded(): void {
    this.gameRunning = false
    this.resetView()
    if (this.restore3D) this.setMode(true)
    this.restore3D = false
  }

  /** WebGL lost: the SVG fallback is flat, so reset everything to the front view. */
  contextLost(): void {
    this.webgl = false
    this.is3D = false
    this.depth = 0
    this.anim = null
    this.spin.yaw = this.spin.pitch = 0
    this.cur.yaw = this.target.yaw = this.cur.pitch = this.target.pitch = 0
  }

  button(): ButtonState {
    const disabled = this.busy
    return {
      hidden: !this.webgl,
      label: this.is3D ? FLATTEN_LABEL : UNFLATTEN_LABEL,
      disabled,
      title: disabled ? BUSY_TITLE : '',
    }
  }
}
