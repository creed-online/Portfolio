import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource-variable/inter'
import { loadEmbeddedData } from '../../src/data/projects'
import { mountFigure } from '../../src/figure'

const params = new URLSearchParams(location.search)
const el = document.querySelector<HTMLElement>('#figure-1')!

loadEmbeddedData(import.meta.env.BASE_URL + 'data/projects.embedded.json')
  .then((data) => {
    const fig = mountFigure(el, data, {
      forceFallback: params.has('static'),
      reducedMotion: params.has('reduced') ? true : undefined,
    })
    const q = params.get('q')
    if (q) fig.search(q)
    const focus = params.get('focus')
    if (focus) fig.focusItem(focus)
    // Handy for headless checks and the console.
    ;(window as unknown as { fig1: typeof fig }).fig1 = fig
    if (import.meta.hot) import.meta.hot.dispose(() => fig.dispose())
  })
  .catch((err: unknown) => {
    el.textContent = `Could not load the figure data: ${String(err)}`
  })
