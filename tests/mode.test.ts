import { describe, expect, it } from 'vitest'
import { BUSY_TITLE, FLATTEN_LABEL, UNFLATTEN_LABEL, ViewMode } from '../src/figure/mode'
import { FLATTEN_S, MAX_PITCH_3D, POSE_3D } from '../src/figure/orbit'
import { DEG, MAX_YAW } from '../src/figure/rotation'

/** Run the animation / damping to rest. */
function settle(vm: ViewMode, seconds = 3): void {
  for (let t = 0; t < seconds; t += 1 / 60) vm.step(1 / 60, false)
}

describe('ViewMode: setMode', () => {
  it('starts in 3D at the home pose (webgl) or flat (fallback)', () => {
    const vm = new ViewMode(true, false)
    expect(vm.is3D).toBe(true)
    expect(vm.depth).toBe(1)
    expect(vm.cur).toEqual({ yaw: POSE_3D.yaw, pitch: POSE_3D.pitch })
    const flat = new ViewMode(false, false)
    expect(flat.is3D).toBe(false)
    expect(flat.depth).toBe(0)
    expect(flat.setMode(true)).toBe(false)
    expect(flat.button().hidden).toBe(true)
  })

  it('flattens over ~0.8s to the front view, and back to the 3D pose', () => {
    const vm = new ViewMode(true, false)
    expect(vm.setMode(false)).toBe(true)
    expect(vm.setMode(false)).toBe(false) // already asked for
    vm.step(FLATTEN_S / 2, false)
    expect(vm.depth).toBeGreaterThan(0.05)
    expect(vm.depth).toBeLessThan(0.95)
    vm.step(FLATTEN_S, false)
    expect(vm.anim).toBeNull()
    expect(vm.depth).toBe(0)
    expect(vm.cur.yaw).toBeCloseTo(0)
    expect(vm.cur.pitch).toBeCloseTo(0)
    expect(vm.setMode(true)).toBe(true)
    vm.step(FLATTEN_S + 0.1, false)
    expect(vm.depth).toBe(1)
    expect(vm.cur.yaw).toBeCloseTo(POSE_3D.yaw)
  })

  it('flattens the short way after many spins', () => {
    const vm = new ViewMode(true, false)
    vm.cur.yaw = vm.target.yaw = 6 * Math.PI + 0.3 // three full turns plus a bit
    vm.setMode(false)
    vm.step(FLATTEN_S + 0.1, false)
    expect(Math.abs(vm.cur.yaw)).toBeLessThan(1e-6)
    expect(Math.abs(vm.cur.yaw)).toBeLessThanOrEqual(MAX_YAW)
  })

  it('snaps under reduced motion', () => {
    const vm = new ViewMode(true, true)
    vm.setMode(false)
    expect(vm.anim).toBeNull()
    expect(vm.depth).toBe(0)
    expect(vm.cur).toEqual({ yaw: 0, pitch: 0 })
  })

  it('labels the button for the current mode', () => {
    const vm = new ViewMode(true, false)
    expect(vm.button()).toMatchObject({ hidden: false, label: FLATTEN_LABEL, disabled: false, title: '' })
    vm.setMode(false)
    expect(vm.button().label).toBe(UNFLATTEN_LABEL)
  })
})

describe('ViewMode: the game', () => {
  it('forces flat, disables the button while loading and playing, and restores 3D afterwards', () => {
    const vm = new ViewMode(true, false)
    vm.beginGameLoad()
    expect(vm.button()).toMatchObject({ disabled: true, title: BUSY_TITLE })
    expect(vm.toggle()).toBe(false)
    vm.gameStarted()
    expect(vm.is3D).toBe(false)
    expect(vm.button().disabled).toBe(true)
    expect(vm.toggle()).toBe(false) // clicks do nothing while playing
    settle(vm)
    expect(vm.depth).toBe(0)
    vm.gameEnded()
    expect(vm.button().disabled).toBe(false)
    expect(vm.is3D).toBe(true)
    settle(vm)
    expect(vm.depth).toBe(1)
    expect(vm.cur.yaw).toBeCloseTo(POSE_3D.yaw)
  })

  it('leaves a flattened figure flat after the game', () => {
    const vm = new ViewMode(true, false)
    vm.setMode(false)
    settle(vm)
    vm.gameStarted()
    vm.gameEnded()
    settle(vm)
    expect(vm.is3D).toBe(false)
    expect(vm.depth).toBe(0)
  })

  it('re-enables the button when the game fails to load', () => {
    const vm = new ViewMode(true, false)
    vm.beginGameLoad()
    vm.gameLoadFailed()
    expect(vm.button().disabled).toBe(false)
    expect(vm.toggle()).toBe(true)
  })
})

describe('ViewMode: context loss', () => {
  it('resets to flat, front view and hides the button', () => {
    const vm = new ViewMode(true, false)
    vm.target.yaw = 5
    vm.spin.yaw = 2
    vm.setMode(false)
    vm.contextLost()
    expect(vm.is3D).toBe(false)
    expect(vm.depth).toBe(0)
    expect(vm.anim).toBeNull()
    expect(vm.spinning).toBe(false)
    expect(vm.cur).toEqual({ yaw: 0, pitch: 0 })
    expect(vm.target).toEqual({ yaw: 0, pitch: 0 })
    expect(vm.button().hidden).toBe(true)
    expect(vm.setMode(true)).toBe(false)
  })
})

describe('ViewMode: resetView (Escape)', () => {
  it('returns to the 3D home pose by the short way', () => {
    const vm = new ViewMode(true, false)
    vm.cur.yaw = vm.target.yaw = 4 * Math.PI + 1
    vm.target.pitch = 1
    vm.spin.yaw = 3
    vm.resetView()
    expect(vm.spinning).toBe(false)
    expect(vm.target.yaw).toBeCloseTo(4 * Math.PI + POSE_3D.yaw)
    expect(vm.target.pitch).toBeCloseTo(POSE_3D.pitch)
  })

  it('returns to the front view when flat', () => {
    const vm = new ViewMode(true, false)
    vm.setMode(false)
    settle(vm)
    vm.target.yaw = 20 * DEG
    vm.resetView()
    expect(vm.target).toEqual({ yaw: 0, pitch: 0 })
  })

  it('retargets a running animation instead of fighting it', () => {
    const vm = new ViewMode(true, false)
    vm.setMode(false)
    vm.resetView()
    expect(vm.anim!.to.yaw).toBe(0)
    expect(vm.anim!.to.pitch).toBe(0)
  })
})

describe('ViewMode: touch and inertia', () => {
  it('coasts after a quick drag release, then stops', () => {
    const vm = new ViewMode(true, false)
    vm.grab(0)
    const start = { yaw: vm.target.yaw, pitch: vm.target.pitch }
    for (let i = 1; i <= 8; i++) vm.dragTo(start, i * 20, 0, i * 16)
    vm.release(true, 8 * 16 + 10)
    expect(vm.spinning).toBe(true)
    const before = vm.target.yaw
    vm.step(1 / 60, false)
    expect(vm.target.yaw).toBeGreaterThan(before)
    settle(vm, 6)
    expect(vm.spinning).toBe(false)
  })

  it('a touch (pointer down) stops the spin', () => {
    const vm = new ViewMode(true, false)
    vm.spin.yaw = 3
    vm.grab(100)
    expect(vm.spinning).toBe(false)
  })

  it('has no momentum when the pointer paused, on reduced motion, when flat or for a plain click', () => {
    const quick = (vm: ViewMode, wasDrag = true, releaseAt = 8 * 16 + 5) => {
      vm.grab(0)
      const s = { yaw: vm.target.yaw, pitch: vm.target.pitch }
      for (let i = 1; i <= 8; i++) vm.dragTo(s, i * 20, 0, i * 16)
      vm.release(wasDrag, releaseAt)
      return vm.spinning
    }
    expect(quick(new ViewMode(true, false))).toBe(true)
    expect(quick(new ViewMode(true, false), true, 1000)).toBe(false)
    expect(quick(new ViewMode(true, true))).toBe(false)
    expect(quick(new ViewMode(true, false), false)).toBe(false)
    const flat = new ViewMode(true, false)
    flat.setMode(false)
    settle(flat)
    expect(quick(flat)).toBe(false)
  })

  it('free orbit has unlimited yaw and ±60° pitch; the flat map keeps ±35° / ±20°', () => {
    const vm = new ViewMode(true, false)
    vm.dragTo({ yaw: 0, pitch: 0 }, 5000, 5000, 16)
    expect(vm.target.yaw).toBeGreaterThan(Math.PI * 2)
    expect(vm.target.pitch).toBeCloseTo(MAX_PITCH_3D)
    vm.setMode(false)
    settle(vm)
    vm.dragTo({ yaw: 0, pitch: 0 }, 5000, 5000, 32)
    expect(vm.target.yaw).toBeCloseTo(MAX_YAW)
    expect(vm.target.pitch).toBeCloseTo(20 * DEG)
  })
})

describe('ViewMode: frameTo', () => {
  it('does not unwind whole turns while a flatten animation runs', () => {
    const vm = new ViewMode(true, false)
    vm.cur.yaw = vm.target.yaw = 4 * Math.PI + 0.2
    vm.setMode(false)
    vm.step(0.1, false)
    vm.frameTo([0.5, 0.2, 0.1])
    // The target is a flat-map yaw (within ±35°) on top of a whole number of turns, not an absolute one.
    const to = vm.anim!.to.yaw
    expect(Math.abs(to - Math.round(to / (2 * Math.PI)) * 2 * Math.PI)).toBeLessThanOrEqual(MAX_YAW + 1e-9)
    expect(Math.abs(to - Math.round(to / (2 * Math.PI)) * 2 * Math.PI)).toBeGreaterThan(0)
    vm.step(FLATTEN_S + 0.1, false)
    expect(Math.abs(vm.cur.yaw)).toBeLessThanOrEqual(MAX_YAW + 1e-9)
  })

  it('turns towards an item in 3D without a long unwind', () => {
    const vm = new ViewMode(true, false)
    vm.cur.yaw = vm.target.yaw = 6 * Math.PI
    vm.frameTo([1, 0, 0.2])
    expect(Math.abs(vm.target.yaw - 6 * Math.PI)).toBeLessThanOrEqual(Math.PI)
  })
})
