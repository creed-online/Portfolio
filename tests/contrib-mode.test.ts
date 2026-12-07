import { describe, expect, it, vi } from 'vitest'
import type { ContribData } from '../src/contrib/data'
import { createModeController } from '../src/contrib/mode'
import { MODE_KEY } from '../src/contrib/skyline'

const data: ContribData = { total: 1, days: [{ date: '2026-12-01', count: 1, level: 1 }] }
const data2: ContribData = { total: 2, days: [{ date: '2026-12-01', count: 2, level: 1 }] }

function setup(opts: { saved?: string; webgl?: boolean; load?: () => Promise<unknown> } = {}) {
  const store = new Map<string, string>(opts.saved ? [[MODE_KEY, opts.saved]] : [])
  const sky = { update: vi.fn(), dispose: vi.fn() }
  const create = vi.fn(() => sky)
  const toggleStates: { visible: boolean; pressed: boolean }[] = []
  const views: string[] = []
  const webgl = vi.fn(() => opts.webgl ?? true)
  const load = vi.fn(opts.load ?? (() => Promise.resolve()))
  const c = createModeController({
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    webgl,
    create,
    load,
    ui: { setToggle: (s) => toggleStates.push(s), showView: (m) => views.push(m), clearReadout: () => {} },
    onError: () => {},
  })
  const last = () => toggleStates[toggleStates.length - 1]
  return { c, sky, create, load, webgl, store, views, last }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('contribution view mode', () => {
  it('runs the WebGL check only in start()', () => {
    const t = setup()
    expect(t.webgl).not.toHaveBeenCalled()
    t.c.start()
    expect(t.webgl).toHaveBeenCalledTimes(1)
  })

  it('keeps the toggle hidden until data arrives, and hidden without WebGL', () => {
    const t = setup()
    t.c.start()
    expect(t.last().visible).toBe(false)
    t.c.onData(data)
    expect(t.last().visible).toBe(true)
    const none = setup({ webgl: false })
    none.c.start()
    none.c.onData(data)
    expect(none.last().visible).toBe(false)
    none.c.toggle()
    expect(none.create).not.toHaveBeenCalled()
  })

  it('applies a saved 3D choice only once data exists', async () => {
    const t = setup({ saved: '3d' })
    t.c.start()
    await flush()
    expect(t.load).not.toHaveBeenCalled()
    t.c.onData(data)
    await flush()
    expect(t.load).toHaveBeenCalledTimes(1)
    expect(t.create).toHaveBeenCalledWith(data)
    expect(t.last()).toEqual({ visible: true, pressed: true })
  })

  it('stays in 2D by default and saves the choice', async () => {
    const t = setup()
    t.c.start()
    t.c.onData(data)
    expect(t.c.mode).toBe('2d')
    expect(t.load).not.toHaveBeenCalled()
    t.c.toggle()
    await flush()
    expect(t.store.get(MODE_KEY)).toBe('3d')
    expect(t.create).toHaveBeenCalledTimes(1)
  })

  it('3D -> 2D -> 3D quickly mounts only once', async () => {
    const t = setup()
    t.c.start()
    t.c.onData(data)
    t.c.toggle()
    t.c.toggle()
    t.c.toggle()
    await flush()
    expect(t.c.mode).toBe('3d')
    expect(t.create).toHaveBeenCalledTimes(1)
    expect(t.views).toEqual(['2d', '3d'])
  })

  it('switching back to 2D disposes the scene', async () => {
    const t = setup()
    t.c.start()
    t.c.onData(data)
    t.c.toggle()
    await flush()
    t.c.toggle()
    await flush()
    expect(t.sky.dispose).toHaveBeenCalledTimes(1)
    expect(t.views.at(-1)).toBe('2d')
    expect(t.store.get(MODE_KEY)).toBe('2d')
  })

  it('a rejected import falls back to 2D and hides the toggle', async () => {
    const t = setup({ load: () => Promise.reject(new Error('chunk')) })
    t.c.start()
    t.c.onData(data)
    t.c.toggle()
    await flush()
    expect(t.c.mode).toBe('2d')
    expect(t.create).not.toHaveBeenCalled()
    expect(t.last().visible).toBe(false)
    expect(t.views.at(-1)).toBe('2d')
  })

  it('a refresh while in 3D updates the scene instead of rebuilding it', async () => {
    const t = setup()
    t.c.start()
    t.c.onData(data)
    t.c.toggle()
    await flush()
    t.c.onData(data2)
    expect(t.sky.update).toHaveBeenCalledWith(data2)
    expect(t.create).toHaveBeenCalledTimes(1)
  })

  it('a refresh while in 2D does not touch 3D', async () => {
    const t = setup()
    t.c.start()
    t.c.onData(data)
    t.c.onData(data2)
    expect(t.sky.update).not.toHaveBeenCalled()
    expect(t.load).not.toHaveBeenCalled()
  })
})
