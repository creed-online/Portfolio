// Soft round glowing point. three.js ShaderMaterial injects precision.

uniform vec3 uColorNoise;
uniform vec3 uColorName;
uniform vec3 uColorAccent;

varying float vName;
varying float vLatent;
varying float vRandom;
varying float vFlicker;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;

  // Bright core with a soft falloff.
  float falloff = 1.0 - smoothstep(0.0, 0.5, d);
  float strength = falloff * falloff;

  vec3 color = mix(uColorNoise, uColorName, vName);
  // A few particles carry the accent colour; more of them once in the latent cloud.
  float accent = step(0.9, vRandom) * 0.7 + vLatent * 0.3;
  color = mix(color, uColorAccent, clamp(accent, 0.0, 1.0));
  // Slight per-particle variation.
  color *= 0.85 + 0.3 * vRandom;

  float brightness = mix(0.6, 1.0, max(vName, vLatent)) * vFlicker;
  gl_FragColor = vec4(color, strength * brightness);

  #include <colorspace_fragment>
}
