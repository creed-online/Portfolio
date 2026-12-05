import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource-variable/inter'
import { mountPortrait, type PortraitHandle } from '../../src/portrait'

declare global {
  interface Window {
    portrait?: PortraitHandle
  }
}

const q = new URLSearchParams(location.search)
const fixed = q.get('p')
const figure = document.getElementById('portrait')!
const handle = mountPortrait(figure, {
  reducedMotion: q.has('reduced') ? q.get('reduced') === '1' : undefined,
  autoplay: fixed == null && q.get('autoplay') !== '0',
})
window.portrait = handle

const slider = document.getElementById('progress') as HTMLInputElement
slider.addEventListener('input', () => handle.setProgress(Number(slider.value)))
if (fixed != null) {
  handle.setProgress(Number(fixed))
  slider.value = fixed
}

if (import.meta.hot) import.meta.hot.dispose(() => handle.dispose())
