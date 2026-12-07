/** GLSL ES 3.00 for the one shared paper canvas: a trail-decay pass and a halftone + raking-light pass. */

export const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

/** Pass 1: trail' = max(trail * decay - floor, stamp). The stamp is a capsule along the pointer's last move. */
export const TRAIL_FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uCss;      // viewport size in CSS px
uniform vec4 uSeg;      // p0.xy, p1.xy in CSS px, y up
uniform float uDecay;
uniform float uFloor;
uniform float uStrength;
uniform float uRadius;
out vec4 o;
void main() {
  float prev = texture(uPrev, vUv).r * uDecay - uFloor;
  vec2 p = vUv * uCss;
  vec2 a = uSeg.xy;
  vec2 ab = uSeg.zw - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  float d = length(p - (a + ab * t));
  float stamp = uStrength * (1.0 - smoothstep(0.0, uRadius, d));
  o = vec4(max(max(prev, 0.0), stamp), 0.0, 0.0, 1.0);
}`

/**
 * Pass 2: lit paper fibre (a tiny height map lit by a lamp at the pointer) under a rotated halftone
 * screen of the trail in infrared. Output is premultiplied alpha.
 */
export const PAPER_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTrail;
uniform sampler2D uFibre;
uniform vec2 uRes;      // canvas size in device px
uniform float uDpr;
uniform vec2 uLamp;     // pointer in device px, y up
uniform float uLampOn;  // 0 = fixed corner light
uniform vec3 uInfrared;
out vec4 o;

const float CELL = 7.0;      // halftone cell, CSS px
const float TILE = 256.0;    // fibre texture size
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 css = frag / uDpr;

  // Raking light on the fibre height map (one texel = one CSS px).
  vec2 uv = css / TILE;
  vec2 e = vec2(1.0 / TILE, 0.0);
  float hL = texture(uFibre, uv - e.xy).r;
  float hR = texture(uFibre, uv + e.xy).r;
  float hD = texture(uFibre, uv - e.yx).r;
  float hU = texture(uFibre, uv + e.yx).r;
  vec3 n = normalize(vec3((hL - hR) * 2.2, (hD - hU) * 2.2, 1.0));
  vec2 toLamp = uLampOn > 0.5 ? (uLamp - frag) / uDpr : vec2(-600.0, 700.0);
  vec3 L = normalize(vec3(toLamp, 520.0));
  float lit = dot(n, L) - L.z;
  float fa = clamp(abs(lit) * 0.9, 0.0, 1.0) * 0.07;
  vec3 grainPm = (lit > 0.0 ? vec3(1.0) : vec3(0.07, 0.06, 0.05)) * fa;

  // Halftone screen at 15 degrees; each dot samples the trail at its own cell centre.
  const float c = 0.9659258;
  const float s = 0.2588190;
  mat2 R = mat2(c, -s, s, c);
  vec2 p = R * css / CELL;
  vec2 id = floor(p);
  vec2 local = fract(p) - 0.5;
  vec2 centreCss = transpose(R) * ((id + 0.5) * CELL);
  float v = texture(uTrail, clamp(centreCss * uDpr / uRes, 0.0, 1.0)).r;
  float r = sqrt(clamp(v, 0.0, 1.0)) * 0.62;
  float aa = 0.9 / CELL;
  float dotA = (1.0 - smoothstep(r - aa, r + aa, length(local))) * step(0.02, v) * 0.42;

  vec3 pm = uInfrared * dotA + grainPm * (1.0 - dotA);
  float a = dotA + fa * (1.0 - dotA);
  o = vec4(pm, a);
}`
