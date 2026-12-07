/**
 * Live GitHub contribution graph (the "Activity" section after the work index).
 * Fetches when the section comes near the viewport, then again every 10 minutes while the tab is
 * visible, so the graph follows new commits without a reload. Falls back to a link if the API fails.
 */
import { CONTRIB_API, GITHUB_PROFILE, contribCaption, contribSvg, parseContributions, type ContribData } from './data'
import { readMode, writeMode, type Mode, type PrefStorage } from './skyline'

function storage(): PrefStorage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** WebGL check without loading three.js. */
function hasWebgl(): boolean {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') ?? c.getContext('webgl')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}

const REFRESH_MS = 10 * 60 * 1000
export const TIMEOUT_MS = 8000

/** Fetches and validates the calendar. Rejects on HTTP errors, bad data, or after 8 s. */
export async function load(fetchImpl: typeof fetch = fetch): Promise<ReturnType<typeof parseContributions>> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(CONTRIB_API, { signal: ctrl.signal })
    if (!res.ok) throw new Error(`contributions: HTTP ${res.status}`)
    return parseContributions(await res.json())
  } finally {
    clearTimeout(timer)
  }
}

export function mountContrib(root: HTMLElement): void {
  const graph = root.querySelector<HTMLElement>('[data-contrib-graph]')
  const total = root.querySelector<HTMLElement>('[data-contrib-total]')
  const readout = root.querySelector<HTMLElement>('[data-contrib-readout]')
  const status = root.querySelector<HTMLElement>('[data-contrib-status]')
  const host = root.querySelector<HTMLElement>('[data-contrib-3d]')
  const toggle = root.querySelector<HTMLButtonElement>('[data-contrib-toggle]')
  if (!graph) return
  let last = 0
  let shown = false
  let latest: ContribData | null = null
  let mode: Mode = '2d'
  let sky: import('./skyline3d').Skyline | null = null
  let switching = 0

  const setReadout = (text: string) => {
    if (readout) readout.textContent = text
  }

  const syncToggle = () => {
    if (!toggle) return
    const on = mode === '3d'
    toggle.setAttribute('aria-pressed', String(on))
    toggle.setAttribute('aria-label', on ? 'Showing the 3D skyline. Switch back to the flat 2D graph' : 'Show the contribution graph as a 3D skyline')
  }

  /** Switches the view. three.js is imported only here, the first time 3D is wanted. */
  const setMode = async (next: Mode) => {
    const ticket = ++switching
    mode = next
    syncToggle()
    setReadout('')
    if (next === '2d') {
      sky?.dispose()
      sky = null
      if (host) host.hidden = true
      graph.hidden = false
      return
    }
    if (!host || !latest) return // shows up when the first data arrives
    try {
      const m = await import('./skyline3d')
      if (ticket !== switching || sky) return // the user already switched again
      sky = m.createSkyline(host, latest, {
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onHover: setReadout,
      })
      host.hidden = false
      graph.hidden = true
    } catch (err) {
      console.error(err)
      mode = '2d'
      sky?.dispose()
      sky = null
      syncToggle()
      if (toggle) toggle.hidden = true
      host.hidden = true
      graph.hidden = false
    }
  }

  if (toggle && host && hasWebgl()) {
    toggle.hidden = false
    mode = readMode(storage())
    syncToggle()
    toggle.addEventListener('click', () => {
      const next: Mode = mode === '3d' ? '2d' : '3d'
      writeMode(storage(), next)
      void setMode(next)
    })
  }

  const refresh = async () => {
    last = Date.now()
    root.setAttribute('aria-busy', 'true')
    try {
      const data = await load()
      latest = data
      graph.innerHTML = contribSvg(data)
      if (sky) sky.update(data)
      else if (mode === '3d' && !host?.querySelector('canvas')) void setMode('3d')
      if (total) total.textContent = contribCaption(data.total)
      if (status) {
        const t = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
        status.textContent = `live · updated ${t}`
      }
      root.dataset.state = 'ready'
      if (!shown) {
        shown = true
        // On narrow screens the graph scrolls sideways: start at the most recent weeks.
        graph.scrollLeft = graph.scrollWidth
      }
    } catch (err) {
      console.error(err)
      // Keep the last good graph if there is one (marked stale: the live dot stops); otherwise show the fallback.
      root.dataset.state = shown ? 'stale' : 'error'
      if (!shown) {
        graph.innerHTML = `<p class="contrib__error">The contribution graph could not load. It's on <a href="${GITHUB_PROFILE}" target="_blank" rel="noopener noreferrer">GitHub</a>.</p>`
      }
      if (status) status.textContent = shown ? 'offline · showing last update' : 'offline'
    } finally {
      root.removeAttribute('aria-busy')
    }
  }

  // Hover readout for mouse users: "3 contributions on Fri, 5 Dec 2026".
  graph.addEventListener('pointerover', (e) => {
    const label = (e.target as Element | null)?.getAttribute?.('data-label')
    if (label) setReadout(label)
  })
  graph.addEventListener('pointerleave', () => {
    setReadout('')
  })

  const start = () => {
    void refresh()
    setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, REFRESH_MS)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - last > REFRESH_MS) void refresh()
    })
  }

  if (typeof IntersectionObserver === 'undefined') return start()
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect()
        start()
      }
    },
    { rootMargin: '400px 0px' },
  )
  io.observe(root)
}
