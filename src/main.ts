import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './style.css'
import { CONTACT, DATA_URL, PORTRAIT_FALLBACK } from './config'
import { loadEmbeddedData, type EmbeddedData } from './data/projects'
import { contactLinks, renderContact } from './ui/contact'
import { buildWorkRows, latentCaption, renderLatentIndex, renderWorkRows } from './ui/work'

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
  if (work) renderWorkRows(work, buildWorkRows(data))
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

function boot(): void {
  initPortraitFallback()
  const links = document.querySelector<HTMLElement>('[data-contact-links]')
  if (links) renderContact(links, contactLinks(CONTACT, base))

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
