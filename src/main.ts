import './style.css'
import { DEFAULT_SEED, NAME_FIT, particleCount } from './config'
import { Engine } from './core/Engine'
import { ParticleSystem } from './particles/ParticleSystem'
import { createNameTargets, fitScale } from './particles/targets/name'
import { ScrollController } from './scroll/ScrollController'
import { registerHeroScroll } from './scroll/hero'
import { HeroUi } from './ui/hud'
import { isMobileLike, prefersReducedMotion } from './utils/motion'
import { randomSeed } from './utils/random'

export interface App {
  engine: Engine
  particles: ParticleSystem
  scroll: ScrollController
  ui: HeroUi
  dispose: () => void
}

function boot(): App | null {
  const reducedMotion = prefersReducedMotion()
  const count = particleCount(isMobileLike())

  let engine: Engine
  try {
    engine = new Engine()
  } catch (err) {
    // No WebGL: the HTML content still works. Full fallback comes in a later task.
    document.documentElement.classList.add('no-webgl')
    console.warn('WebGL unavailable', err)
    return null
  }

  const name = createNameTargets(count, DEFAULT_SEED)
  const particles = new ParticleSystem({
    count,
    seed: DEFAULT_SEED,
    nameTargets: name.positions,
    nameAspect: name.width > 0 ? name.height / name.width : 0,
    pixelRatio: engine.pixelRatio,
    reducedMotion,
  })
  engine.add(particles.points)

  const offResize = engine.onResize(() => {
    const view = engine.viewSize
    particles.setNameScale(
      fitScale(view.width, view.height, particles.nameAspect, NAME_FIT.width, NAME_FIT.height),
    )
    particles.setPixelRatio(engine.pixelRatio)
  })

  const progress = particles.uniforms.uProgress1
  const scroll = new ScrollController({ smooth: !reducedMotion })
  if (reducedMotion) {
    // Skip the morph: show the name straight away, no scroll hint.
    progress.value = 1
    document.querySelector('[data-scroll-hint]')?.classList.add('is-hidden')
  } else {
    registerHeroScroll(scroll, progress)
  }

  const ui = new HeroUi({
    seed: particles.seed,
    onNewSeed: () => {
      const seed = randomSeed()
      particles.setNoiseSeed(seed)
      return seed
    },
  })
  const offScroll = reducedMotion ? () => {} : scroll.onScroll((y) => ui.setScroll(y))
  if (!reducedMotion) ui.setScroll(scroll.scroll)

  const offFrame = engine.onFrame((_delta, elapsed) => {
    particles.update(elapsed)
    ui.update(progress.value)
  })
  engine.start()

  return {
    engine,
    particles,
    scroll,
    ui,
    dispose: () => {
      offFrame()
      offScroll()
      offResize()
      ui.dispose()
      scroll.dispose()
      particles.dispose()
      engine.dispose()
    },
  }
}

const app = boot()

if (import.meta.hot) {
  import.meta.hot.accept()
  import.meta.hot.dispose(() => app?.dispose())
}
