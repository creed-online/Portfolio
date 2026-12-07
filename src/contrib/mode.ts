/**
 * The 2D / 3D view switch, free of the DOM and of three.js so it can be unit-tested with fakes.
 * src/contrib/index.ts supplies the real WebGL check, the dynamic import and the DOM updates.
 */
import type { ContribData } from './data'
import { readMode, writeMode, type Mode, type PrefStorage } from './skyline'

export interface SkylineHandle {
  update(data: ContribData): void
  dispose(): void
}

export interface ModeDeps {
  storage: PrefStorage | null
  /** Checked once, in start(). */
  webgl(): boolean
  /** Mounts the 3D scene (after the dynamic import resolved). */
  create(data: ContribData): SkylineHandle
  /** The dynamic import of the 3D module: rejects if the chunk fails to load. */
  load(): Promise<unknown>
  ui: {
    setToggle(state: { visible: boolean; pressed: boolean }): void
    showView(mode: Mode): void
    clearReadout(): void
  }
  onError?(err: unknown): void
}

export interface ModeController {
  /** Runs the WebGL check and reads the saved choice. */
  start(): void
  /** Fresh data arrived (first load or a refresh). */
  onData(data: ContribData): void
  /** The user pressed the toggle. */
  toggle(): void
  readonly mode: Mode
}

export function createModeController(deps: ModeDeps): ModeController {
  let supported = false
  let mode: Mode = '2d'
  let latest: ContribData | null = null
  let sky: SkylineHandle | null = null
  let ticket = 0

  const sync = () => deps.ui.setToggle({ visible: supported && latest !== null, pressed: mode === '3d' })

  const apply = async (): Promise<void> => {
    const mine = ++ticket
    sync()
    deps.ui.clearReadout()
    if (mode === '2d') {
      sky?.dispose()
      sky = null
      deps.ui.showView('2d')
      return
    }
    if (!latest || sky) return
    try {
      await deps.load()
      if (mine !== ticket || sky || !latest) return // switched again while the module loaded
      sky = deps.create(latest)
      deps.ui.showView('3d')
    } catch (err) {
      deps.onError?.(err)
      sky?.dispose()
      sky = null
      mode = '2d'
      supported = false // the 3D module is unusable: hide the toggle
      sync()
      deps.ui.showView('2d')
    }
  }

  return {
    start() {
      supported = deps.webgl()
      if (supported) mode = readMode(deps.storage)
      sync()
    },
    onData(data) {
      latest = data
      if (!supported) return
      if (sky) sky.update(data)
      else if (mode === '3d') void apply() // a saved 3D choice waits for data
      sync()
    },
    toggle() {
      if (!supported) return
      mode = mode === '3d' ? '2d' : '3d'
      writeMode(deps.storage, mode)
      void apply()
    },
    get mode() {
      return mode
    },
  }
}
