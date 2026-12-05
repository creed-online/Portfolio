import './style.css'
// Fonts (design.md §3) are pending owner approval. Once
// `@fontsource-variable/space-grotesk` and `@fontsource-variable/jetbrains-mono` are
// installed, uncomment the next line. CSS and the name sampler already prefer them.
// import '@fontsource-variable/space-grotesk'; import '@fontsource-variable/jetbrains-mono'
import * as THREE from 'three'
import {
  CAMERA,
  COLORS,
  DATA_URL,
  DEFAULT_SEED,
  LATENT,
  NAME_FIT,
  NAME_FIT_MOBILE,
  NOISE_FILL,
  QUALITY,
  particleCount,
} from './config'
import { Bloom } from './core/bloom'
import { Engine, viewSizeAtDistance } from './core/Engine'
import { QualityGovernor } from './core/quality'
import { loadEmbeddedData, type EmbeddedData } from './data/projects'
import { assignLatentTargets, cloudRadius } from './latent/assign'
import { clusterStyles } from './latent/clusters'
import { Explorer } from './latent/Explorer'
import { ParticleSystem } from './particles/ParticleSystem'
import { noiseExtents } from './particles/targets/noise'
import { createNameTargets, fitScale, nameLinesFor, waitForDisplayFont } from './particles/targets/name'
import { ScrollController } from './scroll/ScrollController'
import { computeSceneRanges, scenePhase, type SceneRanges, type SectionLayout } from './scroll/scenes'
import { HeroUi } from './ui/hud'
import { ProjectPanel } from './ui/panel'
import { renderLegend, renderProjectList } from './ui/projectList'
import { initTerminal } from './ui/terminal'
import { damp } from './utils/math'
import { isMobileLike, prefersReducedMotion } from './utils/motion'
import { randomSeed } from './utils/random'

export interface App {
  engine: Engine
  particles: ParticleSystem
  scroll: ScrollController
  ui: HeroUi
  dispose: () => void
}

const dataUrl = import.meta.env.BASE_URL + DATA_URL

/** Low-end guess: few cores or little memory. Bloom is skipped there. */
function isLowEnd(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return (navigator.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4
}

function measureSections(): SectionLayout | null {
  const box = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { top: r.top + window.scrollY, height: r.height }
  }
  const hero = box('hero')
  const transition = box('transition')
  const explorer = box('explorer')
  const about = box('about')
  return hero && transition && explorer && about ? { hero, transition, explorer, about } : null
}

/** No WebGL: show the name as text and a plain project list grouped by cluster. */
async function bootFallback(reducedMotion: boolean): Promise<void> {
  document.documentElement.classList.add('no-webgl')
  const terminal = document.querySelector<HTMLElement>('[data-terminal]')
  if (terminal) initTerminal(terminal, reducedMotion)
  const list = document.querySelector<HTMLElement>('[data-project-list]')
  try {
    const data = await loadEmbeddedData(dataUrl)
    if (list) renderProjectList(list, data, clusterStyles(data.clusters), 'static')
  } catch (err) {
    console.error(err)
    if (list) list.textContent = 'The project list could not be loaded.'
  }
}

function boot(): App | null {
  const reducedMotion = prefersReducedMotion()
  const mobile = isMobileLike()
  const count = particleCount(mobile)
  if (reducedMotion) document.documentElement.classList.add('reduced-motion')

  let engine: Engine
  try {
    engine = new Engine()
  } catch (err) {
    console.warn('WebGL unavailable, showing the HTML fallback', err)
    void bootFallback(reducedMotion)
    return null
  }

  let lines = nameLinesFor(window.innerWidth)
  const name = createNameTargets(count, DEFAULT_SEED, lines)
  const particles = new ParticleSystem({
    count,
    seed: DEFAULT_SEED,
    nameTargets: name.positions,
    nameAspect: name.width > 0 ? name.height / name.width : 0,
    pixelRatio: engine.pixelRatio,
    reducedMotion,
  })
  engine.add(particles.points)

  const fitHero = () => {
    // Fit at the hero camera distance, wherever the camera currently is.
    const view = viewSizeAtDistance(CAMERA.fov, engine.camera.aspect, CAMERA.z)
    const fit = mobile ? NAME_FIT_MOBILE : NAME_FIT
    particles.setNameScale(fitScale(view.width, view.height, particles.nameAspect, fit.width, fit.height))
    particles.setNoiseExtents(noiseExtents(view.width, view.height, NOISE_FILL))
    particles.setPixelRatio(engine.pixelRatio)
  }
  const resample = () => {
    const next = createNameTargets(count, DEFAULT_SEED, lines)
    particles.setNameTargets(next.positions, next.width > 0 ? next.height / next.width : 0)
    fitHero()
  }
  const offResize = engine.onResize((w) => {
    const nextLines = nameLinesFor(w)
    if (nextLines !== lines) {
      lines = nextLines
      resample()
    } else {
      fitHero()
    }
  })
  // Resample with Space Grotesk once it is available (never blocks the first frame).
  void waitForDisplayFont().then((loaded) => {
    if (loaded) resample()
  })

  const bloom = mobile || isLowEnd() ? null : new Bloom(engine)
  bloom?.setEnabled(true)

  const scroll = new ScrollController({ smooth: !reducedMotion })
  let ranges: SceneRanges | null = null
  const measure = () => {
    const layout = measureSections()
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight
    ranges = layout ? computeSceneRanges(layout, window.innerHeight, maxScroll) : null
  }
  measure()
  const ro = new ResizeObserver(() => measure())
  ro.observe(document.body)

  const ui = new HeroUi({
    seed: particles.seed,
    onNewSeed: () => {
      const seed = randomSeed()
      particles.setNoiseSeed(seed)
      return seed
    },
  })

  const panelEl = document.querySelector<HTMLElement>('[data-panel]')
  const panel = panelEl ? new ProjectPanel(panelEl) : null
  const terminalEl = document.querySelector<HTMLElement>('[data-terminal]')
  const offTerminal = terminalEl ? initTerminal(terminalEl, reducedMotion) : () => {}

  let explorer: Explorer | null = null
  const goToExplorer = () => {
    if (!ranges) return
    const y = ranges.explorer[0] + (ranges.explorer[1] - ranges.explorer[0]) * 0.5
    if (scroll.lenis) scroll.lenis.scrollTo(y, { duration: 1.2 })
    else window.scrollTo({ top: y, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  let disposed = false
  const setupLatent = (data: EmbeddedData) => {
    // The fetch can resolve after an HMR dispose; don't build onto a dead app.
    if (disposed) return
    const styles = clusterStyles(data.clusters)
    const color = new THREE.Color()
    const toLinear = (hex: string): [number, number, number] => {
      color.set(hex)
      return [color.r, color.g, color.b]
    }
    const layout = assignLatentTargets({
      count,
      items: data.items,
      seed: DEFAULT_SEED + 11,
      cloudScale: LATENT.cloudScale,
      perItem: LATENT.particlesPerItem,
      maxItemShare: LATENT.maxItemShare,
      spread: LATENT.knotSpread,
      starInner: LATENT.starInner,
      starOuter: LATENT.starOuter,
      clusterColor: (c) => toLinear(styles.get(c)?.color ?? COLORS.star),
      starColor: toLinear(COLORS.star),
    })
    particles.setLatentLayout(layout)
    ui.setDims(data.meta.dims, data.meta.method)

    const legend = document.querySelector<HTMLElement>('[data-legend]')
    if (legend) renderLegend(legend, data, styles)
    const list = document.querySelector<HTMLElement>('[data-project-list]')
    if (!panel || !list) return
    const buttons = renderProjectList(
      list,
      data,
      styles,
      'interactive',
      (i, button) => explorer?.openItem(i, button),
      (i) => explorer?.focusItem(i),
    )
    explorer = new Explorer({
      engine,
      particles,
      data,
      styles,
      panel,
      buttons,
      reducedMotion,
      radius: cloudRadius(data.items, LATENT.cloudScale, LATENT.knotSpread),
      goToExplorer,
    })
    measure()
  }
  loadEmbeddedData(dataUrl)
    .then(setupLatent)
    .catch((err) => {
      console.error('Project data failed to load; the cloud stays a placeholder.', err)
      document.documentElement.classList.add('no-data')
    })

  // Scroll -> smoothed scene progress. Reduced motion snaps at thresholds and cross-fades fast.
  const initial = ranges ? scenePhase(scroll.scroll, ranges, reducedMotion) : null
  const smooth = { p1: initial?.p1 ?? 0, p2: initial?.p2 ?? 0, p3: initial?.p3 ?? 0 }
  const lambda = reducedMotion ? 14 : 9

  const quality = new QualityGovernor(QUALITY)
  // `?fixed-quality` turns adaptive quality off (useful for screenshots and profiling).
  const adaptive = !new URLSearchParams(window.location.search).has('fixed-quality')
  const applyQuality = (level: number, frameMs: number) => {
    console.info(`[quality] level ${level} (${frameMs.toFixed(1)} ms/frame)`)
    if (level >= 1) bloom?.setEnabled(false)
    if (level >= 2) engine.setMaxPixelRatio(1)
    if (level >= 3) particles.setDrawFraction(0.5)
  }

  const offFrame = engine.onFrame((delta, elapsed) => {
    const phase = ranges ? scenePhase(scroll.scroll, ranges, reducedMotion) : null
    if (phase) {
      smooth.p1 = damp(smooth.p1, phase.p1, lambda, delta)
      smooth.p2 = damp(smooth.p2, phase.p2, lambda, delta)
      smooth.p3 = damp(smooth.p3, phase.p3, lambda, delta)
    }
    particles.setProgress1(smooth.p1)
    particles.setProgress2(smooth.p2)
    particles.setDim(1 - (1 - LATENT.aboutDim) * smooth.p3)
    particles.update(elapsed)
    ui.update(smooth.p1, phase?.scene ?? 1)
    explorer?.update(delta, { p2: smooth.p2, p3: smooth.p3, active: phase?.explorerActive ?? false })

    if (adaptive) {
      const frameMs = quality.frameMs
      const level = quality.sample(delta)
      if (level !== null) applyQuality(level, frameMs)
    }
  })
  engine.start()

  return {
    engine,
    particles,
    scroll,
    ui,
    dispose: () => {
      disposed = true
      offFrame()
      offResize()
      offTerminal()
      ro.disconnect()
      explorer?.dispose()
      panel?.dispose()
      bloom?.dispose()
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
