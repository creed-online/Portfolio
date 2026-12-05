import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { BLOOM, COLORS } from '../config'
import type { Engine } from './Engine'

/**
 * Subtle bloom: RenderPass -> UnrealBloomPass -> OutputPass, installed as the engine's
 * render function. The high threshold keeps the name crisp; only dense cores glow.
 */
export class Bloom {
  private composer: EffectComposer
  private bloom: UnrealBloomPass
  private offResize: () => void
  private engine: Engine
  private active = false
  private clearColor = new THREE.Color(COLORS.background)

  constructor(engine: Engine) {
    this.engine = engine
    const size = new THREE.Vector2(engine.width, engine.height)
    this.composer = new EffectComposer(engine.renderer)
    this.composer.addPass(new RenderPass(engine.scene, engine.camera))
    this.bloom = new UnrealBloomPass(size, BLOOM.strength, BLOOM.radius, BLOOM.threshold)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.offResize = engine.onResize((w, h) => {
      this.composer.setPixelRatio(engine.pixelRatio)
      this.composer.setSize(w, h)
    })
  }

  get enabled(): boolean {
    return this.active
  }

  setEnabled(on: boolean): void {
    this.active = on
    this.engine.setRenderFn(on ? (delta) => this.render(delta) : null)
  }

  private render(delta: number): void {
    // RenderPass clears with autoClear off, reusing the clear value last computed for the
    // screen (sRGB). Re-set it while a linear target is bound, or OutputPass encodes the
    // background twice and it turns grey.
    const r = this.engine.renderer
    r.setRenderTarget(this.composer.readBuffer)
    r.setClearColor(this.clearColor, 1)
    this.composer.render(delta)
  }

  dispose(): void {
    this.setEnabled(false)
    this.offResize()
    this.bloom.dispose()
    this.composer.dispose()
  }
}
