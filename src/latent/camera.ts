/** Pure camera math for the hero -> explorer move. Plain tuples so it is easy to test. */

export type Vec3 = [number, number, number]

export interface Pose {
  position: Vec3
  target: Vec3
}

const DEG = Math.PI / 180

/**
 * Distance at which a sphere of `radius` fits inside a perspective view
 * (vertical fov in degrees, aspect = width / height), with a margin.
 */
export function fitDistance(radius: number, fovDeg: number, aspect: number, margin = 1.1): number {
  const halfV = (fovDeg * DEG) / 2
  const halfH = Math.atan(Math.tan(halfV) * Math.max(aspect, 1e-6))
  const half = Math.min(halfV, halfH)
  return (Math.max(radius, 0) * margin) / Math.sin(half)
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function len(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2])
}

function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s]
}

export function normalize(a: Vec3): Vec3 {
  const l = len(a)
  return l > 0 ? scale(a, 1 / l) : [0, 0, 1]
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/** Spherical interpolation between two unit vectors. */
export function slerpDir(a: Vec3, b: Vec3, t: number): Vec3 {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
  const omega = Math.acos(dot)
  if (omega < 1e-4) return normalize(lerp3(a, b, t))
  if (Math.PI - omega < 1e-4) {
    // Opposite directions: go over the top so we never pass through the target.
    const mid: Vec3 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    return t < 0.5 ? slerpDir(a, mid, t * 2) : slerpDir(mid, b, t * 2 - 1)
  }
  const s = Math.sin(omega)
  const wa = Math.sin((1 - t) * omega) / s
  const wb = Math.sin(t * omega) / s
  return normalize([a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb])
}

/**
 * Interpolate two camera poses: the target moves linearly, the camera orbits around it
 * (direction slerped, distance lerped) so it never cuts through the cloud.
 */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const k = Math.min(1, Math.max(0, t))
  const target = lerp3(a.target, b.target, k)
  const oa = sub(a.position, a.target)
  const ob = sub(b.position, b.target)
  const dist = len(oa) + (len(ob) - len(oa)) * k
  const dir = slerpDir(normalize(oa), normalize(ob), k)
  const off = scale(dir, dist)
  return { position: [target[0] + off[0], target[1] + off[1], target[2] + off[2]], target }
}

/** Pose looking at `target` from `direction` (any length) at `distance`. */
export function poseFrom(target: Vec3, direction: Vec3, distance: number): Pose {
  const d = scale(normalize(direction), distance)
  return { position: [target[0] + d[0], target[1] + d[1], target[2] + d[2]], target: [...target] }
}

/** OrbitControls autoRotateSpeed for a rotation rate in rad/s (three: 2.0 = one turn per 30s). */
export function autoRotateSpeedFor(radPerSecond: number): number {
  return (radPerSecond * 60) / (2 * Math.PI)
}
