import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './style.css'
import { CONTACT, DATA_URL, IS_UPWORK, PORTRAIT_FALLBACK } from './config'
import { loadEmbeddedData, type EmbeddedData } from './data/projects'
import { contactLinks, renderContact } from './ui/contact'
import { initDenoiseHook } from './games/denoise/hook'
import type { FigureHandle } from './figure'
import { mountCopyEmail, toast } from './ui/copy'
import { mountJournal } from './visit/journal'
import { mountPrint } from './visit/print'
import { mountLetterpress, showStamp } from './letterpress'
import { mountReveal } from './ui/reveal'
import { figLetter, mountWorkPreview, type PreviewEntry } from './ui/preview'
import { buildWorkRows, latentCaption, renderLatentIndex, renderWorkRows } from './ui/work'
import { isSearchShortcut } from './ui/shortcut'
import { mostlyInView } from './latent/launch'

const base = import.meta.env.BASE_URL

/** The static portrait path in index.html is root-relative; make sure it follows the site base. */
function initPortraitFallback(): void {
  const img = document.querySelector<HTMLImageElement>('[data-portrait-fallback]')
  if (!img) return
  // No portrait yet: keep the empty frame instead of a broken-image icon and alt text.
  const missing = () => img.classList.add('is-missing')
  img.addEventListener('error', missing)
  img.addEventListener('load', () => img.classList.remove('is-missing'))
  const src = base + PORTRAIT_FALLBACK
  if (!img.src.endsWith(src)) img.src = src
  else if (img.complete && img.naturalWidth === 0) missing()
}

function renderData(data: EmbeddedData): void {
  const work = document.querySelector<HTMLElement>('[data-work-list]')
  if (work) {
    const rows = buildWorkRows(data)
    renderWorkRows(work, rows)
    const entries = new Map<string, PreviewEntry>(
      rows
        .filter((r) => r.url)
        .map((r, i) => [r.id, { id: r.id, caption: `fig. ${figLetter(i)} — ${r.url!.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} ↗` }]),
    )
    mountWorkPreview(work, entries, base)
  }
  const index = document.querySelector<HTMLElement>('[data-latent-index]')
  if (index) renderLatentIndex(index, data)
  const caption = document.querySelector<HTMLElement>('[data-latent-caption]')
  if (caption) {
    const b = document.createElement('b')
    b.textContent = 'Fig. 1.'
    caption.replaceChildren(b, ' ' + latentCaption(data))
  }
}

/**
 * Loads the embedded project data once. The figure module (src/figure/**) can reuse this
 * promise instead of fetching again.
 */
export const embeddedData: Promise<EmbeddedData> = loadEmbeddedData(base + DATA_URL)

/**
 * Portrait: three.js is loaded with a dynamic import so the first paint is HTML and CSS only.
 * The static fallback stays visible until the module draws its canvas, then it is hidden.
 */
async function mountPortraitLazy(): Promise<void> {
  const el = document.querySelector<HTMLElement>('#portrait')
  if (!el) return
  const [{ mountPortrait }, { mountScrub }] = await Promise.all([import('./portrait'), import('./hero/scrub')])
  const portrait = mountPortrait(el)
  const scale = document.querySelector<HTMLElement>('[data-scale]')
  if (scale) mountScrub(scale, portrait) // the hero scale scrubs the portrait
  const frame = el.querySelector<HTMLElement>('[data-portrait-frame]')
  const fallback = el.querySelector<HTMLElement>('[data-portrait-fallback]')
  if (!frame || !fallback) return
  const hide = () => {
    if (frame.querySelector('canvas')) {
      fallback.style.visibility = 'hidden'
      observer.disconnect()
      window.clearTimeout(giveUp)
    }
  }
  const observer = new MutationObserver(hide)
  // Reduced motion or no WebGL: the canvas never appears, so stop watching after a while.
  const giveUp = window.setTimeout(() => observer.disconnect(), 10_000)
  observer.observe(frame, { childList: true })
  hide()
}

let figureHandle: FigureHandle | null = null
let figurePromise: Promise<FigureHandle | null> | null = null

/** Mounts Fig. 1 once (loads three.js and the figure module on first call). */
function ensureFigure(): Promise<FigureHandle | null> {
  figurePromise ??= (async () => {
    const host = document.querySelector<HTMLElement>('#figure-1')
    if (!host) return null
    const [{ mountFigure }, data] = await Promise.all([import('./figure'), embeddedData])
    figureHandle = mountFigure(host, data, {
      flattenButton: document.querySelector<HTMLButtonElement>('[data-flatten-3d]'),
      flyButton: document.querySelector<HTMLButtonElement>('[data-fly-through]'),
      caption: document.querySelector<HTMLElement>('[data-latent-caption]'),
    })
    return figureHandle
  })().catch((err: unknown) => {
    console.error(err)
    figurePromise = null // let a later attempt retry
    return null
  })
  return figurePromise
}

/** GoatCounter pageview and click events: right after first paint (rAF, then a task), through a lazy import. */
function mountAnalytics(): void {
  requestAnimationFrame(() =>
    setTimeout(() => {
      void import('./analytics')
        .then((m) => m.trackClicks(document, m.startAnalytics()))
        .catch((err: unknown) => console.warn(err))
    }, 0),
  )
}

/** The masthead reader count: idle, lazy, and silent on any failure. */
function mountReaderCount(): void {
  const count = document.querySelector<HTMLElement>('[data-reader-count]')
  if (count) void import('./analytics').then((m) => m.mountReaderCount(count)).catch((err: unknown) => console.warn(err))
}

function watchLatent(): void {
  const section = document.querySelector<HTMLElement>('#latent')
  if (!section) return
  if (typeof IntersectionObserver === 'undefined') {
    void ensureFigure()
    return
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect()
        void ensureFigure()
      }
    },
    { rootMargin: '400px 0px' },
  )
  io.observe(section)
}

/**
 * The one place for the search shortcut: `/` or Ctrl/Cmd+K anywhere (except while typing in
 * another field) scrolls to Fig. 1, mounts it if needed and focuses its search.
 */
function wireSearchShortcut(): void {
  document.addEventListener('keydown', (e) => {
    const search = document.querySelector('#figure-1 input[type="search"]')
    if (!isSearchShortcut(e, document.activeElement, search)) return
    e.preventDefault()
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    document.querySelector('#latent')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    void ensureFigure().then((fig) => fig?.focusSearch())
  })
}

/** Fig. 1's header button: bring the figure into view if needed, then start Nearest Neighbour. */
function wirePlayButton(): void {
  const button = document.querySelector<HTMLButtonElement>('[data-play-nn]')
  if (!button) return
  button.addEventListener('click', () => {
    const host = document.querySelector<HTMLElement>('#figure-1')
    if (!host) return
    const r = host.getBoundingClientRect()
    if (!mostlyInView(r.top, r.bottom, window.innerHeight)) {
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      host.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
    }
    void ensureFigure().then((fig) => fig?.startGame())
  })
}

/** Attention threads (About phrases -> related work rows and Fig. 1 dots): lazy, after the data is in. */
async function mountAttentionLazy(): Promise<void> {
  if (!document.querySelector('[data-attn]')) return
  const [data, mod, res] = await Promise.all([embeddedData, import('./attention'), fetch(base + 'data/attention.json')])
  if (!res.ok) return
  const att = mod.validateAttention(await res.json(), new Set(data.items.map((it) => it.id)))
  if (!att) return
  const titles = new Map(data.items.map((it) => [it.id, it.title] as const))
  mod.mountAttention(att, { titles, dot: (id) => figureHandle?.screenPoint(id) ?? null })
}

/** "Worked with Varun?" card, 10 s into a visit (src/reviews/nudge.ts decides when it stays away). */
function mountReviewNudge(): void {
  const host = document.getElementById('reviews')
  if (!host || IS_UPWORK) return
  Promise.all([import('./reviews/nudge'), import('./reviews')])
    .then(([n, rev]) => {
      n.mountNudge({
        upwork: IS_UPWORK,
        // Supabase is set up for the live site; if it ever isn't, "Write a review" lands on "Reviews open soon".
        configured: true,
        sentKey: rev.SENT_KEY,
        onWrite: () => {
          const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
          host.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
          rev.openReviewForm()
        },
      })
    })
    .catch((err: unknown) => console.warn(err))
}

/** Peer review: nothing loads until the section is near the viewport. */
function watchReviews(): void {
  const host = document.querySelector<HTMLElement>('[data-reviews]')
  if (!host) return
  const mount = async () => {
    const m = await import('./reviews')
    if (import.meta.env.DEV && location.search.includes('reviews-mock')) {
      // Dev only: this branch is removed from production builds.
      const { mockFetch } = await import('./reviews/mock')
      m.mountReviews(host, { config: { url: 'http://mock.local', anonKey: 'mock' }, fetch: mockFetch })
      return
    }
    m.mountReviews(host)
  }
  const go = () => void mount().catch((err: unknown) => console.warn(err))
  if (typeof IntersectionObserver === 'undefined') return whenIdle(go)
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect()
        go()
      }
    },
    { rootMargin: '600px 0px' },
  )
  io.observe(host)
}

/** Runs after first paint, when the browser has a quiet moment (or after 1.5 s at the latest). */
function whenIdle(fn: () => void): void {
  const run = () => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200))
  if (document.readyState === 'complete') run()
  else addEventListener('load', run, { once: true })
}

function boot(): void {
  mountJournal()
  initPortraitFallback()
  wireSearchShortcut()
  wirePlayButton()
  initDenoiseHook() // "Denoise me": click the hero name (the game itself loads on demand)
  watchLatent()
  mountPortraitLazy().catch((err: unknown) => console.error(err))
  const infotree = document.querySelector<HTMLElement>('[data-infotree]')
  if (infotree) import('./infotree').then((m) => m.mountInfotree(infotree)).catch((err: unknown) => console.error(err))
  const activity = document.querySelector<HTMLElement>('#activity')
  if (activity) import('./contrib').then((m) => m.mountContrib(activity)).catch((err: unknown) => console.error(err))
  const links = document.querySelector<HTMLElement>('[data-contact-links]')
  if (links) {
    renderContact(links, contactLinks(CONTACT, base))
    mountCopyEmail(links, CONTACT.email, (ok, btn) => showStamp(btn, ok))
  }
  const heading = document.querySelector<HTMLElement>('.contact__title')
  if (heading) mountLetterpress(heading)
  const footerInner = document.querySelector<HTMLElement>('.contact__inner')
  if (footerInner) mountPrint(footerInner, () => embeddedData.then((d) => d.items), toast)
  mountReveal()
  watchReviews()
  whenIdle(mountReviewNudge)
  mountAnalytics()
  whenIdle(mountReaderCount)
  mountAttentionLazy().catch((err: unknown) => console.warn(err))
  whenIdle(() => import('./paper').then((m) => m.mountPaper()).catch((err: unknown) => console.warn(err)))

  embeddedData.then(renderData).catch((err: unknown) => {
    console.error(err)
    const work = document.querySelector<HTMLElement>('[data-work-list]')
    if (work) {
      const li = document.createElement('li')
      li.className = 'work__empty'
      li.textContent = 'The work index could not be loaded.'
      work.replaceChildren(li)
    }
  })
}

boot()
