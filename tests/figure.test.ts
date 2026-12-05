import { describe, expect, it } from 'vitest'
import { Euler, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import rawText from '../public/data/projects.embedded.json?raw'
import type { EmbeddedData } from '../src/data/projects'
import { fallbackCoords, fitDistanceFactor, MARGINS, worldFit } from '../src/figure/fit'
import { allocLabels, layoutLabels, LABEL_GAP_PX, MODE_CLUSTER } from '../src/figure/labels'
import { cosine } from '../src/data/vectors'
import { nearestNeighbours } from '../src/figure/neighbours'
import {
  clampRotation,
  damp,
  DEG,
  dragRotation,
  MAX_PITCH,
  MAX_YAW,
  rotationToward,
  SWAY_AMPLITUDE,
  swayYaw,
} from '../src/figure/rotation'
import {
  DIM_ALPHA,
  DOT_PX,
  EMPTY_SEARCH,
  HOT_RING_PX,
  HOVER_SCALE,
  labelOrder,
  pointStyles,
  searchState,
  type StyleItem,
} from '../src/figure/styles'

const data = JSON.parse(rawText) as EmbeddedData

describe('nearest neighbours', () => {
  it('computes cosine similarity', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1)
    expect(cosine([1, 0], [0, 2])).toBeCloseTo(0)
    expect(cosine([1, 1], [-1, -1])).toBeCloseTo(-1)
    expect(cosine([0, 0], [1, 0])).toBe(0)
  })

  it('returns the top k by cosine, excluding the item itself', () => {
    const items = [
      { id: 'a', embedding: [1, 0, 0] },
      { id: 'b', embedding: [0.9, 0.1, 0] },
      { id: 'c', embedding: [0, 1, 0] },
      { id: 'd', embedding: [0.6, 0.4, 0] },
      { id: 'e', embedding: [-1, 0, 0] },
    ]
    const nn = nearestNeighbours(items, 'a', 3)
    expect(nn.map((r) => r.id)).toEqual(['b', 'd', 'c'])
    expect(nn[0].score).toBeGreaterThan(nn[1].score)
    expect(nearestNeighbours(items, 'missing')).toEqual([])
    expect(nearestNeighbours(items, 'a', 0)).toEqual([])
  })

  it('finds sensible neighbours in the committed data', () => {
    const nn = nearestNeighbours(data.items, 'rag', 3)
    expect(nn).toHaveLength(3)
    expect(nn.map((r) => r.id)).not.toContain('rag')
    for (const r of nn) expect(r.score).toBeLessThanOrEqual(1)
  })
})

describe('label layout', () => {
  /** Two point labels side by side plus helpers to set them up. */
  function setup(n: number) {
    const L = allocLabels(n)
    for (let i = 0; i < n; i++) {
      L.w[i] = 100
      L.h[i] = 20
      L.r[i] = 5
    }
    return L
  }

  it('puts labels to the right of the dot by default', () => {
    const L = setup(1)
    L.x[0] = 100
    L.y[0] = 100
    layoutLabels(L, [0], 800, 400)
    expect(L.visible[0]).toBe(1)
    expect(L.left[0]).toBe(100 + 5 + LABEL_GAP_PX)
    expect(L.top[0]).toBe(90)
  })

  it('flips to the left near the right edge', () => {
    const L = setup(1)
    L.x[0] = 750
    L.y[0] = 100
    layoutLabels(L, [0], 800, 400)
    expect(L.visible[0]).toBe(1)
    expect(L.side[0]).toBe(-1)
    expect(L.left[0] + L.w[0]).toBeLessThanOrEqual(750 - 5)
  })

  it('flips to avoid a higher-priority label, and hides when both sides collide', () => {
    const L = setup(3)
    // 0 and 1 are close; 1 is placed first (higher priority) and takes its right side.
    L.x[0] = 100
    L.y[0] = 100
    L.x[1] = 140
    L.y[1] = 104
    layoutLabels(L, [1, 0], 800, 400)
    expect(L.visible[1]).toBe(1)
    expect(L.side[1]).toBe(1)
    // 0's right side would overlap label 1 and dot 1, so it goes left... but that leaves
    // the bounds (x < 0) with w = 100, so it is hidden.
    expect(L.visible[0]).toBe(0)

    // Move 0 so the left side fits: it flips instead of hiding.
    L.x[0] = 300
    L.x[1] = 340
    layoutLabels(L, [1, 0], 800, 400)
    expect(L.visible[0]).toBe(1)
    expect(L.side[0]).toBe(-1)
  })

  it('priority decides who keeps the spot', () => {
    // In a 250px-wide box only the left side fits, so the two labels compete for it.
    const L = setup(2)
    L.w.fill(150)
    L.x[0] = 180
    L.y[0] = 100
    L.x[1] = 180
    L.y[1] = 104
    layoutLabels(L, [0, 1], 250, 400)
    expect([L.visible[0], L.visible[1]]).toEqual([1, 0])
    layoutLabels(L, [1, 0], 250, 400)
    expect([L.visible[0], L.visible[1]]).toEqual([0, 1])
  })

  it('always shows forced labels, and respects the reserved rect', () => {
    const L = setup(2)
    L.w.fill(150)
    L.x[0] = 180
    L.y[0] = 100
    L.x[1] = 180
    L.y[1] = 104
    L.forced[1] = 1
    layoutLabels(L, [0, 1], 250, 400)
    expect(L.visible[1]).toBe(1)

    const R = setup(1)
    R.x[0] = 30
    R.y[0] = 30
    layoutLabels(R, [0], 800, 400, { x: 0, y: 0, w: 300, h: 60 })
    expect(R.visible[0]).toBe(0)
  })

  it('hides off-screen anchors and centres cluster labels above, else below', () => {
    const L = setup(2)
    L.x[0] = NaN
    L.y[0] = NaN
    L.mode[1] = MODE_CLUSTER
    L.r[1] = 0
    L.x[1] = 400
    L.y[1] = 10
    layoutLabels(L, [0, 1], 800, 400)
    expect(L.visible[0]).toBe(0)
    expect(L.visible[1]).toBe(1)
    expect(L.left[1]).toBe(350)
    expect(L.top[1]).toBe(10 + LABEL_GAP_PX) // no room above
  })

  it('places every label of the real data without overlaps on a desktop plot', () => {
    const n = data.items.length
    const L = allocLabels(n)
    data.items.forEach((it, i) => {
      const p = fallbackCoords(it.position)
      L.x[i] = (p.x / 100) * 1312
      L.y[i] = (p.y / 100) * 560
      L.w[i] = it.title.length * 8
      L.h[i] = 22
      L.r[i] = 7
    })
    const order = labelOrder(data.items, EMPTY_SEARCH, -1)
    layoutLabels(L, order, 1312, 560)
    const shown = [...L.visible].map((v, i) => (v ? i : -1)).filter((i) => i >= 0)
    expect(shown.length).toBeGreaterThan(n / 2)
    for (const a of shown) {
      for (const b of shown) {
        if (a >= b) continue
        const overlap =
          L.left[a] < L.left[b] + L.w[b] && L.left[a] + L.w[a] > L.left[b] && L.top[a] < L.top[b] + L.h[b] && L.top[a] + L.h[a] > L.top[b]
        expect(overlap).toBe(false)
      }
    }
  })
})

describe('rotation math', () => {
  it('clamps to ±35° yaw and ±20° pitch', () => {
    expect(MAX_YAW).toBeCloseTo(35 * DEG)
    expect(MAX_PITCH).toBeCloseTo(20 * DEG)
    expect(clampRotation({ yaw: 2, pitch: -2 })).toEqual({ yaw: MAX_YAW, pitch: -MAX_PITCH })
    expect(clampRotation({ yaw: 0.1, pitch: 0.05 })).toEqual({ yaw: 0.1, pitch: 0.05 })
  })

  it('damps towards the target, frame-rate independently', () => {
    expect(damp(0, 1, 10, 0)).toBe(0)
    const once = damp(0, 1, 10, 0.1)
    let twice = damp(0, 1, 10, 0.05)
    twice = damp(twice, 1, 10, 0.05)
    expect(once).toBeCloseTo(twice)
    expect(once).toBeGreaterThan(0)
    expect(once).toBeLessThan(1)
    expect(damp(0, 1, 10, 10)).toBeCloseTo(1)
  })

  it('maps a drag to a clamped rotation from the start pose', () => {
    const out = { yaw: 0, pitch: 0 }
    dragRotation({ yaw: 0, pitch: 0 }, 50, 0, out)
    expect(out.yaw).toBeGreaterThan(0)
    expect(out.pitch).toBe(0)
    dragRotation({ yaw: 0, pitch: 0 }, 10_000, -10_000, out)
    expect(out).toEqual({ yaw: MAX_YAW, pitch: -MAX_PITCH })
  })

  it('sways within ±4° and not at all at weight 0', () => {
    for (let t = 0; t < 30; t += 0.37) {
      expect(Math.abs(swayYaw(t, 1))).toBeLessThanOrEqual(SWAY_AMPLITUDE + 1e-12)
      expect(swayYaw(t, 0) === 0).toBe(true)
    }
    expect(SWAY_AMPLITUDE).toBeCloseTo(4 * DEG)
  })

  it('turns a point towards the camera, within the limits', () => {
    const r = rotationToward([2, 0, 0.5])
    expect(r.yaw).toBeLessThan(0)
    expect(Math.abs(r.yaw)).toBeLessThanOrEqual(MAX_YAW)
    // After yawing, the point is nearer the camera (+z) and nearer the middle (x = 0).
    const x = 2 * Math.cos(r.yaw) + 0.5 * Math.sin(r.yaw)
    const z = -2 * Math.sin(r.yaw) + 0.5 * Math.cos(r.yaw)
    expect(Math.abs(x)).toBeLessThan(2)
    expect(z).toBeGreaterThan(0.5)
    expect(rotationToward([0, 0, 1])).toEqual({ yaw: -0, pitch: 0 })
    expect(rotationToward([0, 5, 1]).pitch).toBeCloseTo(MAX_PITCH)
  })
})

describe('point styles', () => {
  const items: StyleItem[] = [
    { id: 'p', kind: 'project' },
    { id: 's', kind: 'skill' },
    { id: 't', kind: 'tool' },
  ]

  it('fills projects and rings skills/tools, nothing hot without a search', () => {
    const s = pointStyles(items, EMPTY_SEARCH, -1)
    expect([...s.fill]).toEqual([1, 0, 0])
    expect([...s.hot]).toEqual([0, 0, 0])
    expect([...s.size]).toEqual([DOT_PX.project, DOT_PX.skill, DOT_PX.tool])
    expect([...s.alpha]).toEqual([1, 1, 1])
  })

  it('turns a hovered project infrared, but not hovered skills/tools or the hot match', () => {
    expect([...pointStyles(items, EMPTY_SEARCH, 0).fill]).toEqual([2, 0, 0])
    expect([...pointStyles(items, EMPTY_SEARCH, 1).fill]).toEqual([1, 0, 0])
    const search = { query: 'x', ranked: ['p'], matches: new Set(['p']), best: 'p' }
    const s = pointStyles(items, search, 0)
    expect(s.fill[0]).toBe(1)
    expect(s.hot[0]).toBe(1)
  })

  it('makes exactly one point hot (the best match) and dims non-matches', () => {
    const search = { query: 'x', ranked: ['s', 'p'], matches: new Set(['s', 'p']), best: 's' }
    const s = pointStyles(items, search, -1)
    expect([...s.hot]).toEqual([0, 1, 0])
    expect(s.size[1]).toBe(DOT_PX.hot + 2 * HOT_RING_PX)
    expect([...s.alpha]).toEqual([1, 1, DIM_ALPHA])
  })

  it('dims everything when nothing matches, and scales the hovered point', () => {
    const none = { query: 'zzz', ranked: [], matches: new Set<string>(), best: null }
    const s = pointStyles(items, none, 0)
    expect([...s.hot]).toEqual([0, 0, 0])
    expect([...s.alpha]).toEqual([DIM_ALPHA, DIM_ALPHA, DIM_ALPHA])
    expect(s.size[0]).toBeCloseTo(DOT_PX.project * HOVER_SCALE)
  })

  it('orders labels: hot, hovered, matches, then projects > skills > tools', () => {
    const list: StyleItem[] = [
      { id: 't1', kind: 'tool' },
      { id: 's1', kind: 'skill' },
      { id: 'p1', kind: 'project' },
      { id: 'p2', kind: 'project' },
    ]
    expect(labelOrder(list, EMPTY_SEARCH, -1)).toEqual([2, 3, 1, 0])
    expect(labelOrder(list, EMPTY_SEARCH, 0)).toEqual([0, 2, 3, 1])
    const search = { query: 'x', ranked: ['s1', 't1'], matches: new Set(['s1', 't1']), best: 's1' }
    expect(labelOrder(list, search, 3)).toEqual([1, 3, 0, 2])
  })
})

describe('search integration', () => {
  it('picks the best match id from the keyword ranking', () => {
    const s = searchState('rag', data.items)
    expect(s.best).toBe('rag')
    expect(s.ranked[0]).toBe('rag')
    expect(s.matches?.has('rag')).toBe(true)
  })

  it('finds agent work for "agent"', () => {
    const s = searchState('agent', data.items)
    expect(s.best).not.toBeNull()
    expect(s.ranked).toContain('spok1')
    const best = data.items.find((it) => it.id === s.best)!
    expect(best.cluster).toBe(data.clusters.find((c) => c.name === 'Agents & Automation')!.id)
  })

  it('treats a blank query as no search and an unmatched one as all-dim', () => {
    expect(searchState('   ', data.items)).toBe(EMPTY_SEARCH)
    const none = searchState('zebra', data.items)
    expect(none.best).toBeNull()
    expect(none.matches?.size).toBe(0)
  })
})

describe('layout mapping', () => {
  it('maps position into percentage coords inside the axes', () => {
    const tl = fallbackCoords([-1, 1, 0])
    const br = fallbackCoords([1, -1, 0])
    expect(tl.x).toBeCloseTo(MARGINS.left * 100)
    expect(tl.y).toBeCloseTo(MARGINS.top * 100)
    expect(br.x).toBeCloseTo(100 - MARGINS.right * 100)
    expect(br.y).toBeCloseTo(100 - MARGINS.bottom * 100)
    const c = fallbackCoords([0, 0, 0.7])
    expect(c.x).toBeCloseTo((MARGINS.left + (1 - MARGINS.left - MARGINS.right) / 2) * 100)
    // Out-of-range values are clamped into the axes.
    expect(fallbackCoords([5, -5, 0])).toEqual(br)
  })

  it('every real item lands inside the plot', () => {
    for (const it of data.items) {
      const p = fallbackCoords(it.position)
      expect(p.x).toBeGreaterThan(0)
      expect(p.x).toBeLessThan(100)
      expect(p.y).toBeGreaterThan(0)
      expect(p.y).toBeLessThan(100)
    }
  })

  it('the WebGL front view matches the fallback layout at z = 0', () => {
    for (const aspect of [1312 / 560, 360 / 560]) {
      const cam = new PerspectiveCamera(25, aspect, 0.1, 100)
      cam.position.set(0, 0, 10)
      cam.lookAt(0, 0, 0)
      cam.updateMatrixWorld()
      const fit = worldFit(aspect, 25, 10)
      for (const pos of [[-1, 1, 0], [1, -1, 0], [0.3, -0.4, 0]]) {
        const v = new Vector3(pos[0] * fit.sx + fit.ox, pos[1] * fit.sy + fit.oy, 0).project(cam)
        const want = fallbackCoords(pos)
        expect(((v.x + 1) / 2) * 100).toBeCloseTo(want.x, 4)
        expect(((1 - v.y) / 2) * 100).toBeCloseTo(want.y, 4)
      }
    }
  })
})

describe('rotated fit', () => {
  const aspect = 1312 / 560
  const D = 10
  const fit = worldFit(aspect, 25, D)
  const box = { l: MARGINS.left * 100, r: 100 - MARGINS.right * 100, t: MARGINS.top * 100, b: 100 - MARGINS.bottom * 100 }

  type Pos = readonly (readonly number[])[]
  const dataPos: Pos = data.items.map((it) => it.position)
  // Corners of the full [-1, 1]^3 cube: the worst case any embedding can produce.
  const cube: Pos = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])))

  function project(yaw: number, pitch: number, useFit: boolean, positions: Pos = dataPos) {
    const m = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, 0)).setPosition(fit.ox, fit.oy, 0)
    const n = positions.length
    const world = new Float32Array(n * 3)
    positions.forEach((pos, i) => {
      const v = new Vector3(pos[0] * fit.sx, pos[1] * fit.sy, pos[2] * fit.sz).applyMatrix4(m)
      world.set([v.x, v.y, v.z], i * 3)
    })
    const f = useFit ? fitDistanceFactor(world, n, fit, D) : 1
    const cam = new PerspectiveCamera(25, aspect, 0.1, 100)
    cam.position.set(0, 0, D * f)
    cam.updateMatrixWorld()
    const pts = positions.map((_, i) => new Vector3(world[i * 3], world[i * 3 + 1], world[i * 3 + 2]).project(cam))
    return { f, pts: pts.map((v) => ({ x: ((v.x + 1) / 2) * 100, y: ((1 - v.y) / 2) * 100 })) }
  }

  it('is 1 for a flat cloud seen head-on', () => {
    const flat = new Float32Array([fit.ox + fit.sx, fit.oy, 0, fit.ox - fit.sx, fit.oy - fit.sy, 0])
    expect(fitDistanceFactor(flat, 2, fit, D)).toBeCloseTo(1)
  })

  it('keeps every point inside the axes at the rotation limits', () => {
    for (const [yaw, pitch] of [
      [MAX_YAW, MAX_PITCH],
      [-MAX_YAW, MAX_PITCH],
      [MAX_YAW, -MAX_PITCH],
      [-MAX_YAW, -MAX_PITCH],
    ]) {
      for (const positions of [dataPos, cube]) {
        const { f, pts } = project(yaw, pitch, true, positions)
        expect(f).toBeGreaterThanOrEqual(1)
        for (const p of pts) {
          expect(p.x).toBeGreaterThanOrEqual(box.l - 1e-6)
          expect(p.x).toBeLessThanOrEqual(box.r + 1e-6)
          expect(p.y).toBeGreaterThanOrEqual(box.t - 1e-6)
          expect(p.y).toBeLessThanOrEqual(box.b + 1e-6)
        }
      }
    }
    // Without the fit, the worst-case cube leaves the box (this is what the fit is for).
    // Uses the cube, not the real data, so the check doesn't depend on one embedding run.
    const raw = project(MAX_YAW, -MAX_PITCH, false, cube)
    expect(raw.pts.some((p) => p.x < box.l || p.x > box.r || p.y < box.t || p.y > box.b)).toBe(true)
  })
})
