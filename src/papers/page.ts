/**
 * Entry for every paper page (work/<id>/index.html). The text is static HTML; this adds the
 * fonts and styles, the TOC's active-section highlight, the reading time and the Fig. A
 * halftone → screenshot cross-fade. It never imports the paper content.
 */
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/400.css'
import '../tokens.css'
import './papers.css'
import { readingMinutes } from './logic.ts'
import { startAnalytics, trackClicks } from '../analytics'

try {
  trackClicks(document, startAnalytics()) // GoatCounter pageview for this paper page
} catch (err) {
  console.warn(err) // analytics must never stop the page from rendering
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Recounts the reading time from the same prose the build counted (`[data-read]`). */
function updateReadingTime(): void {
  const out = document.querySelector<HTMLElement>('[data-reading-time]')
  if (!out) return
  const text = [...document.querySelectorAll<HTMLElement>('[data-read]')].map((el) => el.textContent ?? '').join(' ')
  out.textContent = `Reading time ${readingMinutes(text)} min`
}

/** Marks the TOC link of the section being read with aria-current. */
function wireToc(): void {
  const links = new Map<string, HTMLAnchorElement>()
  for (const a of document.querySelectorAll<HTMLAnchorElement>('.pp-toc a[href^="#"]')) {
    links.set(a.hash.slice(1), a)
  }
  const sections = [...links.keys()].map((id) => document.getElementById(id)).filter((s) => s !== null)
  if (!sections.length || !('IntersectionObserver' in window)) return

  const visible = new Set<string>()
  const setActive = (id: string | undefined) => {
    for (const [key, a] of links) {
      if (key === id) a.setAttribute('aria-current', 'location')
      else a.removeAttribute('aria-current')
    }
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target.id)
        else visible.delete(e.target.id)
      }
      // The first section (in page order) inside the reading band wins.
      setActive(sections.find((s) => visible.has(s.id))?.id)
    },
    { rootMargin: '-15% 0px -55% 0px' },
  )
  sections.forEach((s) => io.observe(s))
}

/** Resolves with a loaded image, or null if the file is missing (so we never show a broken image). */
function load(src: string, alt: string, className: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.alt = alt
    img.className = className
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/**
 * Fig. A: the halftone preview shows first, then cross-fades to the real screenshot when the
 * figure scrolls into view. Missing files leave the typographic fallback in place.
 */
async function wireFigA(): Promise<void> {
  const frame = document.querySelector<HTMLElement>('[data-fig-a]')
  if (!frame) return
  const id = frame.dataset.figA ?? ''
  const base = `${import.meta.env.BASE_URL}previews/${id}`
  const alt = frame.dataset.alt ?? ''

  const [ht, sharp] = await Promise.all([
    reduceMotion ? Promise.resolve(null) : load(`${base}-ht.webp`, '', 'pp-fig__ht'),
    load(`${base}.jpg`, alt, 'pp-fig__img'),
  ])
  if (ht) frame.append(ht)
  if (!sharp) return
  frame.append(sharp)

  const reveal = () => frame.classList.add('is-sharp')
  // Without a halftone the dot-texture fallback is what fades into the screenshot.
  if (reduceMotion || !('IntersectionObserver' in window)) {
    reveal()
    return
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        reveal()
        io.disconnect()
      }
    },
    { threshold: 0.45 },
  )
  io.observe(frame)
}

updateReadingTime()
wireToc()
void wireFigA()
