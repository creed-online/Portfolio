/**
 * Live GitHub contribution graph (the "Activity" section after the work index).
 * Fetches when the section comes near the viewport, then again every 10 minutes while the tab is
 * visible, so the graph follows new commits without a reload. Falls back to a link if the API fails.
 */
import { CONTRIB_API, GITHUB_PROFILE, contribCaption, contribSvg, parseContributions } from './data'
import { createModeController } from './mode'
import type { PrefStorage } from './skyline'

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

  const setReadout = (text: string) => {
    if (readout) readout.textContent = text
  }

  let skyModule: typeof import('./skyline3d') | null = null
  const modes = createModeController({
    storage: storage(),
    webgl: () => !!toggle && !!host && hasWebgl(),
    // three.js is imported only here, the first time 3D is wanted.
    load: async () => {
      skyModule = await import('./skyline3d')
    },
    create: (data) =>
      skyModule!.createSkyline(host!, data, {
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onHover: setReadout,
      }),
    ui: {
      setToggle: ({ visible, pressed }) => {
        if (!toggle) return
        toggle.hidden = !visible
        toggle.setAttribute('aria-pressed', String(pressed))
      },
      showView: (m) => {
        if (host) host.hidden = m !== '3d'
        graph.hidden = m === '3d'
      },
      clearReadout: () => setReadout(''),
    },
    onError: (err) => console.error(err),
  })
  toggle?.addEventListener('click', () => modes.toggle())

  const refresh = async () => {
    last = Date.now()
    root.setAttribute('aria-busy', 'true')
    try {
      const data = await load()
      graph.innerHTML = contribSvg(data)
      modes.onData(data)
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
    modes.start() // the WebGL check waits until the section is near the viewport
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
