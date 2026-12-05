import { LATENT_RADIUS } from '../../config'
import { mulberry32, pointOnSphere } from '../../utils/random'

/** Placeholder latent targets: a sphere shell. Replaced by the project cloud later. */
export function createSphereShellTargets(
  count: number,
  seed: number,
  radius: number = LATENT_RADIUS,
): Float32Array {
  const rng = mulberry32(seed)
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const [x, y, z] = pointOnSphere(rng, radius)
    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  }
  return out
}
