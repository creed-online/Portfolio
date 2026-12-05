import * as THREE from 'three'
import vertexShader from '../shaders/particles.vert.glsl?raw'
import fragmentShader from '../shaders/particles.frag.glsl?raw'
import { COLORS, PARTICLE_SIZE } from '../config'
import { mulberry32 } from '../utils/random'
import { createNoiseTargets } from './targets/noise'
import { createSphereShellTargets } from './targets/latent'

export interface ParticleOptions {
  count: number
  seed: number
  /** Unit-width name target (count * 3 floats). */
  nameTargets: Float32Array
  /** Height / width of the name target, used to fit it on screen. */
  nameAspect: number
  pixelRatio: number
  reducedMotion?: boolean
}

export interface ParticleUniforms {
  [name: string]: THREE.IUniform
  uTime: THREE.IUniform<number>
  uProgress1: THREE.IUniform<number>
  uProgress2: THREE.IUniform<number>
  uPixelRatio: THREE.IUniform<number>
  uSize: THREE.IUniform<number>
  uNameScale: THREE.IUniform<number>
  uMotion: THREE.IUniform<number>
  uColorNoise: THREE.IUniform<THREE.Color>
  uColorName: THREE.IUniform<THREE.Color>
  uColorAccent: THREE.IUniform<THREE.Color>
}

/**
 * One THREE.Points with three target shapes per particle (aNoise, aName, aLatent).
 * The vertex shader blends between them with uProgress1 / uProgress2.
 */
export class ParticleSystem {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly uniforms: ParticleUniforms
  readonly count: number
  readonly nameAspect: number
  private seedValue: number

  constructor(options: ParticleOptions) {
    const { count, seed } = options
    if (options.nameTargets.length !== count * 3) {
      throw new Error(`nameTargets must have ${count * 3} floats`)
    }
    this.count = count
    this.seedValue = seed
    this.nameAspect = options.nameAspect

    const geometry = new THREE.BufferGeometry()
    const noise = new THREE.BufferAttribute(createNoiseTargets(count, seed), 3)
    // `position` shares the noise buffer: three needs it for the draw count.
    geometry.setAttribute('position', noise)
    geometry.setAttribute('aNoise', noise)
    geometry.setAttribute('aName', new THREE.BufferAttribute(options.nameTargets, 3))
    geometry.setAttribute(
      'aLatent',
      new THREE.BufferAttribute(createSphereShellTargets(count, seed + 1), 3),
    )
    const rng = mulberry32(seed + 2)
    const random = new Float32Array(count)
    for (let i = 0; i < count; i++) random[i] = rng()
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(random, 1))

    this.uniforms = {
      uTime: { value: 0 },
      uProgress1: { value: 0 },
      uProgress2: { value: 0 },
      uPixelRatio: { value: options.pixelRatio },
      uSize: { value: PARTICLE_SIZE },
      uNameScale: { value: 1 },
      uMotion: { value: options.reducedMotion ? 0 : 1 },
      uColorNoise: { value: new THREE.Color(COLORS.noise) },
      uColorName: { value: new THREE.Color(COLORS.name) },
      uColorAccent: { value: new THREE.Color(COLORS.accent) },
    }

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    this.points = new THREE.Points(geometry, material)
    // Positions are computed in the shader; the CPU bounding sphere is meaningless.
    this.points.frustumCulled = false
  }

  get seed(): number {
    return this.seedValue
  }

  /** Regenerate the noise positions from a new seed (the "new seed" button). */
  setNoiseSeed(seed: number): void {
    this.seedValue = seed
    const attr = this.points.geometry.getAttribute('aNoise') as THREE.BufferAttribute
    ;(attr.array as Float32Array).set(createNoiseTargets(this.count, seed))
    attr.needsUpdate = true
  }

  /** Replace the latent targets (count * 3 floats), e.g. with project-cloud positions. */
  setLatentTargets(positions: Float32Array): void {
    if (positions.length !== this.count * 3) {
      throw new Error(`latent targets must have ${this.count * 3} floats`)
    }
    const attr = this.points.geometry.getAttribute('aLatent') as THREE.BufferAttribute
    ;(attr.array as Float32Array).set(positions)
    attr.needsUpdate = true
  }

  setProgress1(value: number): void {
    this.uniforms.uProgress1.value = value
  }

  setProgress2(value: number): void {
    this.uniforms.uProgress2.value = value
  }

  setNameScale(scale: number): void {
    this.uniforms.uNameScale.value = scale
  }

  setPixelRatio(ratio: number): void {
    this.uniforms.uPixelRatio.value = ratio
  }

  update(elapsed: number): void {
    this.uniforms.uTime.value = elapsed
  }

  dispose(): void {
    this.points.geometry.dispose()
    this.points.material.dispose()
    this.points.removeFromParent()
  }
}
