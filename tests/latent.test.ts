import { describe, expect, it } from 'vitest'
import { assignLatentTargets, cloudRadius, particlesPerItem } from '../src/latent/assign'
import { clusterCentroids, clusterStyles } from '../src/latent/clusters'
import { autoRotateSpeedFor, fitDistance, lerpPose, poseFrom, slerpDir, type Vec3 } from '../src/latent/camera'
import { pickNearest, projectToScreen } from '../src/latent/pick'
import { noiseExtents } from '../src/particles/targets/noise'
import { fitScale } from '../src/particles/targets/name'
import { viewSizeAtDistance } from '../src/core/Engine'
import { Matrix4, PerspectiveCamera, Vector3 } from 'three'

const items = [
  { position: [1, 0, 0], cluster: 0 },
  { position: [-0.5, 0.5, 0.2], cluster: 1 },
  { position: [0, -1, -1], cluster: 1 },
]

const base = {
  items,
  seed: 7,
  cloudScale: 3,
  perItem: 20,
  maxItemShare: 0.2,
  spread: 0.1,
  starInner: 32,
  starOuter: 64,
  clusterColor: (c: number): [number, number, number] => [c, 0.5, 0.25],
  starColor: [0.1, 0.2, 0.3] as [number, number, number],
}

describe('particlesPerItem', () => {
  it('respects the item share budget', () => {
    expect(particlesPerItem(20000, 14, 22, 0.2)).toBe(22)
    expect(particlesPerItem(100, 14, 22, 0.2)).toBe(1)
    expect(particlesPerItem(10, 14, 22, 0.2)).toBe(0)
    expect(particlesPerItem(100, 0, 22, 0.2)).toBe(0)
  })
})

describe('assignLatentTargets', () => {
  const count = 2000
  const layout = assignLatentTargets({ ...base, count })

  it('gives every particle a finite target', () => {
    expect(layout.positions.length).toBe(count * 3)
    expect(layout.item.length).toBe(count)
    expect(layout.color.length).toBe(count * 3)
    expect(layout.positions.every(Number.isFinite)).toBe(true)
  })

  it('puts item particles first, near their item', () => {
    expect(layout.perItem).toBe(20)
    for (let i = 0; i < count; i++) {
      const it = layout.item[i]
      if (i < 60) {
        expect(it).toBe(Math.floor(i / 20))
        const p = items[it].position.map((v) => v * 3)
        const d = Math.hypot(
          layout.positions[i * 3] - p[0],
          layout.positions[i * 3 + 1] - p[1],
          layout.positions[i * 3 + 2] - p[2],
        )
        expect(d).toBeLessThan(0.1 * 6) // within 6 sigma (3D)
        expect(layout.color[i * 3]).toBe(items[it].cluster)
      } else {
        expect(it).toBe(-1)
      }
    }
  })

  it('places the first particle of each knot exactly on the item', () => {
    expect(layout.positions[0]).toBeCloseTo(3)
    expect(layout.positions[1]).toBeCloseTo(0)
  })

  it('puts stars on the shell, outside the cloud radius', () => {
    const r = cloudRadius(items, 3, 0.1)
    for (let i = 60; i < count; i++) {
      const d = Math.hypot(layout.positions[i * 3], layout.positions[i * 3 + 1], layout.positions[i * 3 + 2])
      expect(d).toBeGreaterThanOrEqual(32 - 1e-3)
      expect(d).toBeLessThanOrEqual(64 + 1e-3)
      expect(d).toBeGreaterThan(r)
      expect(layout.color[i * 3]).toBeCloseTo(0.1)
    }
  })

  it('is deterministic per seed', () => {
    const again = assignLatentTargets({ ...base, count })
    expect(Array.from(again.positions)).toEqual(Array.from(layout.positions))
  })

  it('works with no items (all stars)', () => {
    const l = assignLatentTargets({ ...base, items: [], count: 50 })
    expect(Array.from(l.item).every((v) => v === -1)).toBe(true)
  })
})

describe('clusters', () => {
  it('maps known names to their fixed style', () => {
    const s = clusterStyles([
      { id: 0, name: 'Full Stack' },
      { id: 3, name: 'llm & agents' },
    ])
    expect(s.get(0)?.color).toBe('#F0E442')
    expect(s.get(0)?.shape).toBe('square')
    expect(s.get(3)?.shape).toBe('circle')
  })

  it('gives unknown names unused styles, then cycles', () => {
    const s = clusterStyles([
      { id: 0, name: 'Infra' },
      { id: 1, name: 'Robotics' },
      { id: 2, name: 'Games' },
      { id: 3, name: 'Audio' },
      { id: 4, name: 'Extra' },
    ])
    const shapes = [1, 2, 3].map((id) => s.get(id)?.shape)
    expect(new Set(shapes).size).toBe(3)
    expect(shapes).not.toContain('triangle')
    expect(s.get(4)?.shape).toBeDefined()
  })

  it('computes centroids per cluster', () => {
    const c = clusterCentroids(items, 2)
    expect(c.get(0)).toEqual([2, 0, 0])
    const c1 = c.get(1)!
    expect(c1[0]).toBeCloseTo(-0.5)
    expect(c1[1]).toBeCloseTo(-0.5)
    expect(c1[2]).toBeCloseTo(-0.8)
  })
})

describe('camera math', () => {
  it('needs more distance on portrait screens', () => {
    const land = fitDistance(4, 45, 16 / 9)
    const port = fitDistance(4, 45, 390 / 844)
    expect(port).toBeGreaterThan(land)
    // The fitted sphere stays inside the narrow dimension.
    const view = viewSizeAtDistance(45, 390 / 844, port)
    expect(view.width / 2).toBeGreaterThan(4)
  })

  it('lerps poses at the ends and keeps distance monotonic', () => {
    const a = poseFrom([0, 0, 0], [0, 0, 1], 12)
    const b = poseFrom([1, 0, 0], [1, 1, 1], 20)
    expect(lerpPose(a, b, 0).position).toEqual(a.position)
    const end = lerpPose(a, b, 1)
    end.position.forEach((v, i) => expect(v).toBeCloseTo(b.position[i]))
    let last = 0
    for (let t = 0; t <= 1; t += 0.1) {
      const p = lerpPose(a, b, t)
      const d = Math.hypot(...(p.position.map((v, i) => v - p.target[i]) as Vec3))
      expect(d).toBeGreaterThanOrEqual(last - 1e-9)
      last = d
    }
  })

  it('never passes through the target for opposite directions', () => {
    const a = poseFrom([0, 0, 0], [0, 0, 1], 10)
    const b = poseFrom([0, 0, 0], [0, 0, -1], 10)
    const mid = lerpPose(a, b, 0.5)
    expect(Math.hypot(...mid.position)).toBeCloseTo(10)
    const d = slerpDir([1, 0, 0], [0, 1, 0], 0.5)
    expect(d[0]).toBeCloseTo(Math.SQRT1_2)
  })

  it('converts rad/s to OrbitControls autoRotateSpeed', () => {
    // three: autoRotateSpeed 2 = one turn in 30 s.
    expect(autoRotateSpeedFor((2 * Math.PI) / 30)).toBeCloseTo(2)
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

describe('viewport fit', () => {
  it('scales the noise volume to the view', () => {
    const land = viewSizeAtDistance(45, 16 / 9, 12)
    const port = viewSizeAtDistance(45, 390 / 844, 12)
    const a = noiseExtents(land.width, land.height)
    const b = noiseExtents(port.width, port.height)
    expect(a.x).toBeCloseTo(land.width * 0.55)
    expect(b.x).toBeLessThan(a.x)
    expect(b.x * 2).toBeLessThan(port.width * 1.2)
    expect(b.y).toBeCloseTo(a.y)
    expect(noiseExtents(-1, -1).x).toBe(0)
  })

  it('fits a three-line name on a portrait phone', () => {
    const port = viewSizeAtDistance(45, 390 / 844, 12)
    const w = fitScale(port.width, port.height, 0.8, 0.88, 0.5)
    expect(w).toBeLessThanOrEqual(port.width * 0.88 + 1e-9)
    expect(w * 0.8).toBeLessThanOrEqual(port.height * 0.5 + 1e-9)
  })
})
