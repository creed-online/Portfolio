/** Entry for the /links page (links/index.html): the vertical Infotree for social bios. */
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/400.css'
import '../src/tokens.css'
import '../src/infotree/infotree.css'
import './links.css'
import { PORTRAIT_FALLBACK } from '../src/config'
import { INFOTREE } from '../src/infotree/data'
import { renderVertical, wireHighlight } from '../src/infotree/render'
import { startAnalytics, trackClicks } from '../src/analytics'

try {
  trackClicks(document, startAnalytics()) // GoatCounter pageview for /links
} catch (err) {
  console.warn(err) // analytics must never stop the page from rendering
}

const base = import.meta.env.BASE_URL

const img = document.querySelector<HTMLImageElement>('[data-links-portrait]')
if (img && !img.src.endsWith(base + PORTRAIT_FALLBACK)) img.src = base + PORTRAIT_FALLBACK

const primary = INFOTREE.flatMap((c) => c.leaves).find((l) => l.primary)
const cta = document.querySelector<HTMLAnchorElement>('[data-links-email]')
if (cta && primary) cta.href = primary.href

const tree = document.querySelector<HTMLElement>('[data-infotree]')
if (tree) {
  renderVertical(tree, INFOTREE, { headingLevel: 2, caption: 'Fig. 2 — tap a leaf to trace it' })
  wireHighlight(tree)
}
