// Soft round glowing point. three.js ShaderMaterial injects precision.

uniform vec3 uColorNoise;
uniform vec3 uColorName;
uniform float uDim;

varying float vName;
varying float vLatent;
varying float vRandom;
varying float vFlicker;
varying float vIsItem;
varying float vEmphasis;
varying vec3 vColor;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;

  // Bright core with a soft falloff.
  float falloff = 1.0 - smoothstep(0.0, 0.5, d);
  float strength = falloff * falloff;

  // grey = noise, warm white = signal, hue = cluster / star (design.md §2).
  vec3 color = mix(uColorNoise, uColorName, vName);
  color = mix(color, vColor, vLatent);
  // Slight per-particle variation.
  color *= 0.9 + 0.2 * vRandom;

  // Alpha targets: noise .5, name .9, stars .25-.5, items .8 (x emphasis).
  float alphaHero = mix(0.5, 0.9, vName);
  float alphaLatent = mix(0.25 + 0.25 * vRandom, 0.8 * min(vEmphasis, 1.6), vIsItem);
  float alpha = mix(alphaHero, alphaLatent, vLatent) * vFlicker * uDim;

  gl_FragColor = vec4(color, strength * alpha);

  #include <colorspace_fragment>
}
