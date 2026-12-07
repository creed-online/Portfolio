import { paperFeatures } from './math'
import { mountHeadingLight, mountPlates } from './plates'

/**
 * "Print craft": misregistered plates, a diffusion trail and raking light on the paper.
 * Loaded lazily after first paint (see main.ts), so none of this is in the main chunk's critical path.
 */
let mounted = false

/** Mounts the paper layer once; later calls do nothing (no second listener or canvas). */
export function mountPaper(): void {
  if (mounted) return
  mounted = true
  const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches
  const probe = document.createElement('canvas')
  const features = paperFeatures({
    reducedMotion: mq('(prefers-reduced-motion: reduce)'),
    forcedColors: mq('(forced-colors: active)'),
    finePointer: mq('(pointer: fine) and (hover: hover)'),
    hasWebGL2: typeof WebGL2RenderingContext !== 'undefined' && !!probe.getContext,
  })
  if (features.plates) mountPlates(features.plateGain)
  if (features.light) mountHeadingLight()
  if (features.gl) {
    // The canvas is the only part that needs WebGL; failing to get a context leaves the CSS grain.
    import('./gl').then((m) => m.mountPaperGL(document, features.trail)).catch((err: unknown) => console.warn(err))
  }
}
