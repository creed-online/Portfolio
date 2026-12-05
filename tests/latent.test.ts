import { describe, expect, it } from 'vitest'
import { clusterCentroids } from '../src/latent/clusters'
import { pickNearest, projectToScreen } from '../src/latent/pick'
import { Matrix4, PerspectiveCamera, Vector3 } from 'three'

const items = [
  { position: [1, 0, 0], cluster: 0 },
  { position: [-0.5, 0.5, 0.2], cluster: 1 },
  { position: [0, -1, -1], cluster: 1 },
]

describe('clusters', () => {
  it('computes centroids per cluster', () => {
    const c = clusterCentroids(items, 2)
    expect(c.get(0)).toEqual([2, 0, 0])
    const c1 = c.get(1)!
    expect(c1[0]).toBeCloseTo(-0.5)
    expect(c1[1]).toBeCloseTo(-0.5)
    expect(c1[2]).toBeCloseTo(-0.8)
  })
})

describe('screen-space picking', () => {
  const pts = [
    { x: 100, y: 100, depth: 0.5 },
    { x: 110, y: 100, depth: 0.2 },
    { x: 300, y: 300, depth: 0.9 },
    { x: 400, y: 400, depth: 1.5 }, // clipped
  ]

  it('returns the nearest point within the radius', () => {
    expect(pickNearest(pts, 101, 100, 20)).toBe(0)
    expect(pickNearest(pts, 109, 101, 20)).toBe(1)
    expect(pickNearest(pts, 290, 300, 20)).toBe(2)
  })

  it('returns -1 when nothing is close or the point is clipped', () => {
    expect(pickNearest(pts, 200, 200, 20)).toBe(-1)
    expect(pickNearest(pts, 400, 400, 20)).toBe(-1)
    expect(pickNearest([], 0, 0, 20)).toBe(-1)
  })

  it('prefers the nearer point on a tie', () => {
    expect(pickNearest(pts, 105, 100, 20)).toBe(1)
  })

  it('projects like three.js', () => {
    const cam = new PerspectiveCamera(45, 2, 0.1, 100)
    cam.position.set(1, 2, 10)
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld()
    const vp = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    const world = [0.5, -0.3, 1]
    const s = projectToScreen(world, vp.elements, 800, 400)
    const v = new Vector3(...world).project(cam)
    expect(s.x).toBeCloseTo((v.x * 0.5 + 0.5) * 800)
    expect(s.y).toBeCloseTo((0.5 - v.y * 0.5) * 400)
    expect(s.depth).toBeCloseTo(v.z)
    // Behind the camera.
    expect(projectToScreen([2, 4, 20], vp.elements, 800, 400).depth).toBe(Infinity)
  })
})
