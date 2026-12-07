import { describe, expect, it } from 'vitest'
import {
  clampPitch3D,
  depthFade,
  depthNorm,
  depthOrder,
  edgeLabelPose,
  easeInOutCubic,
  FAR_ALPHA,
  FAR_SCALE,
  flattenPose,
  FLATTEN_S,
  inertiaStep,
  labelDepthVisible,
  LABEL_MIN_FADE,
  INERTIA_STALE_MS,
  MAX_PITCH_3D,
  MAX_SPIN,
  nearestTurn,
  orbitDrag,
  orbitToward,
  releaseVelocity,
  rotatedRect,
  trackVelocity,
  wrapAngle,
} from '../src/figure/orbit'
import { DEG } from '../src/figure/rotation'
import { allocLabels, layoutLabels } from '../src/figure/labels'

describe('orbit drag', () => {
  it('has unlimited yaw and a ±60° pitch clamp', () => {
    expect(MAX_PITCH_3D).toBeCloseTo(60 * DEG)
    const out = { yaw: 0, pitch: 0 }
    orbitDrag({ yaw: 0, pitch: 0 }, 100_000, -100_000, 0.006, out)
    expect(out.yaw).toBeCloseTo(600) // not clamped: spins freely
    expect(out.pitch).toBeCloseTo(-MAX_PITCH_3D)
    expect(clampPitch3D(5)).toBeCloseTo(MAX_PITCH_3D)
  })

  it('wraps yaw into (-π, π]', () => {
    expect(wrapAngle(0)).toBe(0)
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI)
    expect(wrapAngle(-3 * Math.PI)).toBeCloseTo(Math.PI)
    expect(wrapAngle(2 * Math.PI + 0.3)).toBeCloseTo(0.3)
    expect(wrapAngle(-2 * Math.PI - 0.3)).toBeCloseTo(-0.3)
  })

  it('finds the nearest full turn', () => {
    expect(nearestTurn(0.4)).toBeCloseTo(0)
    expect(nearestTurn(2 * Math.PI + 0.4)).toBeCloseTo(2 * Math.PI)
    expect(nearestTurn(-4 * Math.PI - 0.2)).toBeCloseTo(-4 * Math.PI)
  })
})

describe('inertia', () => {
  it('decays the velocity and moves less each frame', () => {
    let a = 0
    let v = 3
    let last = Infinity
    for (let i = 0; i < 30; i++) {
      const s = inertiaStep(a, v, 1 / 60)
      expect(s.vel).toBeLessThan(v)
      expect(s.angle - a).toBeLessThan(last)
      last = s.angle - a
      a = s.angle
      v = s.vel
    }
  })

  it('travels the same distance at any frame rate', () => {
    const run = (dt: number) => {
      let a = 0
      let v = 2
      for (let t = 0; t < 1 - 1e-9; t += dt) ({ angle: a, vel: v } = inertiaStep(a, v, dt))
      return a
    }
    expect(run(1 / 30)).toBeCloseTo(run(1 / 120), 5)
  })

  it('stops below the threshold and ignores zero velocity or dt', () => {
    expect(inertiaStep(1, 0.01, 0.016).vel).toBe(0)
    expect(inertiaStep(1, 0, 0.016)).toEqual({ angle: 1, vel: 0 })
    expect(inertiaStep(1, 2, 0)).toEqual({ angle: 1, vel: 2 })
    let v = 5
    for (let i = 0; i < 600 && v !== 0; i++) v = inertiaStep(0, v, 1 / 60).vel
    expect(v).toBe(0)
  })

  it('tracks a capped, smoothed drag velocity', () => {
    expect(trackVelocity(0, 0.1, 0.1)).toBeGreaterThan(0)
    expect(trackVelocity(0, 0.1, 0.1)).toBeLessThan(1)
    expect(trackVelocity(0, 100, 0.001)).toBe(MAX_SPIN)
    expect(trackVelocity(2, 5, 0)).toBe(2)
  })

  it('gives no momentum when the pointer paused, on reduced motion or when barely moving', () => {
    expect(releaseVelocity(2, 10, false)).toBe(2)
    expect(releaseVelocity(2, INERTIA_STALE_MS + 1, false)).toBe(0)
    expect(releaseVelocity(2, 10, true)).toBe(0)
    expect(releaseVelocity(0.001, 10, false)).toBe(0)
  })
})

describe('turning towards an item in 3D', () => {
  it('brings the point to the front, taking the short way round', () => {
    const r = orbitToward([1, 0, 0.2], 0)
    expect(r.yaw).toBeLessThan(0)
    // Item behind the cloud: from a yaw near 2π the shortest turn stays near 2π.
    const back = orbitToward([0, 0, -1], 2 * Math.PI - 0.1)
    expect(Math.abs(back.yaw - (2 * Math.PI - 0.1))).toBeLessThanOrEqual(Math.PI + 1e-9)
    const x = 1 * Math.cos(r.yaw) + 0.2 * Math.sin(r.yaw)
    expect(Math.abs(x)).toBeLessThan(1)
  })

  it('clamps pitch to ±60°', () => {
    expect(orbitToward([0, 9, 1], 0).pitch).toBeCloseTo(MAX_PITCH_3D)
    expect(orbitToward([0, -9, 1], 0).pitch).toBeCloseTo(-MAX_PITCH_3D)
  })
})

describe('flatten animation', () => {
  const from = { yaw: 1.2, pitch: 0.5, depth: 1 }
  const to = { yaw: 0, pitch: 0, depth: 0 }

  it('is eased, with fixed endpoints', () => {
    expect(FLATTEN_S).toBeCloseTo(0.8)
    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(1)).toBe(1)
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5)
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1)
    expect(easeInOutCubic(2)).toBe(1)
    expect(flattenPose(from, to, 0)).toEqual(from)
    expect(flattenPose(from, to, FLATTEN_S)).toEqual(to)
    expect(flattenPose(from, to, 5)).toEqual(to)
  })

  it('moves depth and rotation together and monotonically', () => {
    let prev = flattenPose(from, to, 0)
    for (let t = 0.05; t <= FLATTEN_S; t += 0.05) {
      const p = flattenPose(from, to, t)
      expect(p.depth).toBeLessThanOrEqual(prev.depth)
      expect(p.yaw).toBeLessThanOrEqual(prev.yaw)
      expect(p.pitch).toBeLessThanOrEqual(prev.pitch)
      prev = p
    }
    const mid = flattenPose(from, to, FLATTEN_S / 2)
    expect(mid.depth).toBeCloseTo(0.5)
    expect(mid.yaw).toBeCloseTo(0.6)
  })

  it('unflattens by running the other way', () => {
    expect(flattenPose(to, from, FLATTEN_S / 2).depth).toBeCloseTo(0.5)
    expect(flattenPose(to, from, 0.2).depth).toBeLessThan(0.5)
  })
})

describe('depth cues', () => {
  it('normalises a distance into 0..1 over the cloud, safely for a flat cloud', () => {
    expect(depthNorm(8, 8, 12)).toBe(0)
    expect(depthNorm(12, 8, 12)).toBe(1)
    expect(depthNorm(10, 8, 12)).toBeCloseTo(0.5)
    expect(depthNorm(20, 8, 12)).toBe(1)
    expect(depthNorm(10, 10, 10)).toBe(0)
  })

  it('shrinks and fades with distance, and not at all when flat', () => {
    expect(depthFade(0, 1)).toEqual({ scale: 1, alpha: 1 })
    expect(depthFade(1, 1).scale).toBeCloseTo(FAR_SCALE)
    expect(depthFade(1, 1).alpha).toBeCloseTo(FAR_ALPHA)
    expect(depthFade(1, 0)).toEqual({ scale: 1, alpha: 1 })
    const a = depthFade(0.3, 1)
    const b = depthFade(0.8, 1)
    expect(b.scale).toBeLessThan(a.scale)
    expect(b.alpha).toBeLessThan(a.alpha)
    expect(depthFade(0.8, 0.5).alpha).toBeGreaterThan(b.alpha)
  })

  it('puts nearer labels first but keeps forced ones in front', () => {
    const order = [0, 1, 2, 3]
    const fade = [0.3, 1, 0.3, 1]
    const out: number[] = []
    depthOrder(order, fade, [0, 0, 0, 0], 4, out)
    expect(out).toEqual([1, 0, 3, 2]) // a near label overtakes a far one a place ahead
    depthOrder(order, fade, [1, 0, 0, 0], 4, out)
    expect(out[0]).toBe(0)
    depthOrder(order, [1, 1, 1, 1], [0, 0, 0, 0], 4, out)
    expect(out).toEqual(order)
  })
})

describe('depth cue parity and label visibility', () => {
  it('never depth-hides a forced label, and hides faint ones only while cues are on', () => {
    expect(labelDepthVisible(0, true, true)).toBe(true)
    expect(labelDepthVisible(FAR_ALPHA, false, true)).toBe(false)
    expect(labelDepthVisible(LABEL_MIN_FADE, false, true)).toBe(true)
    expect(labelDepthVisible(0, false, false)).toBe(true)
  })

  it('draws no allocation-free surprises: depthFade and inertiaStep fill a given out object', () => {
    const o = { scale: 0, alpha: 0 }
    expect(depthFade(1, 1, o)).toBe(o)
    const s = { angle: 0, vel: 0 }
    expect(inertiaStep(0, 2, 0.016, s)).toBe(s)
    expect(s.vel).toBeLessThan(2)
  })
})

describe('edge labels', () => {
  const pose = { x: 0, y: 0, deg: 0, flipped: false }
  it('rides the edge, outside the box, and reads upright', () => {
    expect(edgeLabelPose({ x: 100, y: 200, dx: 50, dy: 0, ox: 0, oy: 3 }, 10, pose)).toBe(true)
    expect(pose).toMatchObject({ x: 100, y: 210, flipped: false })
    expect(pose.deg).toBeCloseTo(0)
  })
  it('keeps a vertical front-view edge reading bottom to top (UMAP-2 →)', () => {
    edgeLabelPose({ x: 0, y: 0, dx: 0, dy: -80, ox: -1, oy: 0 }, 10, pose)
    expect(pose.deg).toBeCloseTo(-90)
    expect(pose.flipped).toBe(false)
  })
  it('flips the arrow instead of running upside down once spun', () => {
    edgeLabelPose({ x: 0, y: 0, dx: -50, dy: 4, ox: 0, oy: 1 }, 10, pose)
    expect(pose.flipped).toBe(true)
    expect(Math.abs(pose.deg)).toBeLessThan(90)
  })
  it('hides when off screen or seen end-on', () => {
    expect(edgeLabelPose({ x: NaN, y: 0, dx: 5, dy: 5, ox: 0, oy: 1 }, 10, pose)).toBe(false)
    expect(edgeLabelPose({ x: 5, y: 5, dx: 0.2, dy: 0.1, ox: 0, oy: 1 }, 10, pose)).toBe(false)
  })
})

describe('edge label reservation', () => {
  it('bounds a turned label by |w cos|+|h sin| by |w sin|+|h cos|, centred', () => {
    const r = { x: 0, y: 0, w: 0, h: 0 }
    rotatedRect(100, 50, 60, 12, 0, r)
    expect(r).toEqual({ x: 70, y: 44, w: 60, h: 12 })
    rotatedRect(100, 50, 60, 12, -90, r)
    expect(r.w).toBeCloseTo(12)
    expect(r.h).toBeCloseTo(60)
    expect(r.x).toBeCloseTo(94)
    expect(r.y).toBeCloseTo(20)
    rotatedRect(0, 0, 10, 10, 45, r)
    expect(r.w).toBeCloseTo(14.142, 2)
  })

  it('keeps project labels off the rect in 3D, and lets them sit there once it collapses (flat)', () => {
    const place = (reserved: { x: number; y: number; w: number; h: number }) => {
      const L = allocLabels(1)
      L.x[0] = 100
      L.y[0] = 50
      L.r[0] = 4
      L.w[0] = 60
      L.h[0] = 14
      layoutLabels(L, [0], 400, 200, [reserved], null)
      return L
    }
    const rect = { x: 0, y: 0, w: 0, h: 0 }
    rotatedRect(125, 50, 60, 12, 0, rect) // 3D: right where the dot's label wants to go
    const blocked = place(rect)
    expect(blocked.visible[0] === 0 || blocked.side[0] === -1).toBe(true)
    expect(blocked.visible[0] === 0 || blocked.left[0] + blocked.w[0] <= rect.x - 1).toBe(true)
    // Flat: the figure collapses the rect, so the label takes its usual spot to the right.
    const flat = place({ x: -1000, y: -1000, w: 0, h: 0 })
    expect(flat.visible[0]).toBe(1)
    expect(flat.side[0]).toBe(1)
  })
})
