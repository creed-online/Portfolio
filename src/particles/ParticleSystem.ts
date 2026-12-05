import * as THREE from 'three'
import vertexShader from '../shaders/particles.vert.glsl?raw'
import fragmentShader from '../shaders/particles.frag.glsl?raw'
import { COLORS, PARTICLE_SIZE } from '../config'
import { mulberry32 } from '../utils/random'
import { createNoiseTargets, type Extents } from './targets/noise'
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
  uColorStar: THREE.IUniform<THREE.Color>
  /** Half extents the unit noise cube is scaled by (follows the viewport). */
  uNoiseExtent: THREE.IUniform<THREE.Vector3>
  /** Global brightness (dims the cloud behind the About section). */
  uDim: THREE.IUniform<number>
}

/** Noise is generated in a unit cube and scaled in the shader by uNoiseExtent. */
const UNIT: Extents = { x: 1, y: 1, z: 1 }

export interface LatentLayoutData {
  positions: Float32Array
  /** Item index per particle, -1 for stars. */
  item: Float32Array
  /** RGB per particle in linear space. */
  color: Float32Array
}

/**
 * One THREE.Points with three target shapes per particle (aNoise, aName, aLatent).
 * The vertex shader blends between them with uProgress1 / uProgress2.
 */
export class ParticleSystem {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly uniforms: ParticleUniforms
  readonly count: number
  nameAspect: number
  private seedValue: number
  /** Item index per particle (-1 = star), for emphasis updates. */
  private itemOf: Float32Array

  constructor(options: ParticleOptions) {
    const { count, seed } = options
    if (options.nameTargets.length !== count * 3) {
      throw new Error(`nameTargets must have ${count * 3} floats`)
    }
    this.count = count
    this.seedValue = seed
    this.nameAspect = options.nameAspect

    const geometry = new THREE.BufferGeometry()
    const noise = new THREE.BufferAttribute(createNoiseTargets(count, seed, UNIT), 3)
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
    // Until project data loads everything is a star-coloured placeholder.
    this.itemOf = new Float32Array(count).fill(-1)
    geometry.setAttribute('aItem', new THREE.BufferAttribute(this.itemOf, 1))
    const star = new THREE.Color(COLORS.star)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) star.toArray(colors, i * 3)
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('aEmphasis', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1))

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
      uColorStar: { value: new THREE.Color(COLORS.star) },
      uNoiseExtent: { value: new THREE.Vector3(9, 6, 5) },
      uDim: { value: 1 },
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
    ;(attr.array as Float32Array).set(createNoiseTargets(this.count, seed, UNIT))
    attr.needsUpdate = true
  }

  /** Scale the unit noise cube to these half extents (world units). */
  setNoiseExtents(extents: Extents): void {
    this.uniforms.uNoiseExtent.value.set(extents.x, extents.y, extents.z)
  }

  /** Replace the name targets, e.g. after the web font loads or the layout changes. */
  setNameTargets(positions: Float32Array, aspect: number): void {
    if (positions.length !== this.count * 3) {
      throw new Error(`name targets must have ${this.count * 3} floats`)
    }
    const attr = this.points.geometry.getAttribute('aName') as THREE.BufferAttribute
    ;(attr.array as Float32Array).set(positions)
    attr.needsUpdate = true
    this.nameAspect = aspect
  }

  /** Scene C/D layout: positions, item index and colour for every particle. */
  setLatentLayout(layout: LatentLayoutData): void {
    this.setLatentTargets(layout.positions)
    const g = this.points.geometry
    if (layout.item.length !== this.count || layout.color.length !== this.count * 3) {
      throw new Error('latent layout size does not match the particle count')
    }
    this.itemOf.set(layout.item)
    ;(g.getAttribute('aItem') as THREE.BufferAttribute).needsUpdate = true
    const color = g.getAttribute('aColor') as THREE.BufferAttribute
    ;(color.array as Float32Array).set(layout.color)
    color.needsUpdate = true
  }

  /**
   * Per-item emphasis: 1 = normal, > 1 brighter and larger (hover, search match),
   * < 1 dimmed. Stars are unaffected.
   */
  setItemEmphasis(perItem: ArrayLike<number>): void {
    const attr = this.points.geometry.getAttribute('aEmphasis') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    let changed = false
    for (let i = 0; i < this.count; i++) {
      const it = this.itemOf[i]
      if (it < 0) continue
      const v = perItem[it] ?? 1
      if (arr[i] !== v) {
        arr[i] = v
        changed = true
      }
    }
    if (changed) attr.needsUpdate = true
  }

  /** Draw only the first `fraction` of particles (item particles come first). */
  setDrawFraction(fraction: number): void {
    const n = Math.max(1, Math.floor(this.count * Math.min(Math.max(fraction, 0), 1)))
    this.points.geometry.setDrawRange(0, n)
  }

  setDim(value: number): void {
    this.uniforms.uDim.value = value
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
