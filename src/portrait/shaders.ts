// Dot shaders. `position.xy` is the dot's grid target. Positions are frame fractions
// ((0,0) top-left); the vertex shader maps them straight to clip space, so the
// orthographic camera is only a formality.
// Flight / fade timing mirrors dotFly / dotAlpha in timeline.ts.

export const vertexShader = /* glsl */ `
uniform float uTime;      // seconds on the timeline (progress * TOTAL)
uniform float uWidthPx;   // frame width in device px
uniform float uFocal;     // perspective focal length in depth units
uniform float uFly;
uniform float uFadeAfter;
uniform float uFade;
uniform float uOpacity;
uniform float uStartScale;
uniform float uAspect;    // frame width / height
uniform float uRelief;    // 1 at noise, 0 once landed (p >= 0.7): relief z scale
uniform vec2 uRot;        // (about x, about y) radians: fly-in swing of the relief

attribute vec3 aStart;
attribute float aSize;
attribute float aDelay;
attribute float aPhase;

varying float vAlpha;

float easeOutExpo(float t) {
  float k = clamp(t, 0.0, 1.0);
  return k >= 1.0 ? 1.0 : (1.0 - exp2(-10.0 * k)) / (1.0 - exp2(-10.0));
}

void main() {
  float local = uTime - aDelay;
  float e = easeOutExpo(local / uFly);
  float rest = 1.0 - e;

  // 3D noise: drift on a slow wobble that dies out as the dot lands.
  vec2 wobble = 0.035 * rest * vec2(sin(uTime * 2.7 + aPhase), cos(uTime * 2.1 + aPhase * 1.7));
  vec2 p = mix(aStart.xy, position.xy, e) + wobble;
  // Fly from scattered depth onto the dot's own relief z.
  // The relief fades out with progress so landed dots hit their grid targets exactly (no
  // perspective offset) when the crisp image fades in.
  float z = mix(aStart.z, position.z * uRelief, e);

  // Rotate about the frame centre in width units (y is scaled by 1/aspect so the turn is true).
  vec3 v = vec3(p.x - 0.5, (p.y - 0.5) / uAspect, z);
  float cx = cos(uRot.x), sx = sin(uRot.x), cy = cos(uRot.y), sy = sin(uRot.y);
  v = vec3(v.x, v.y * cx - v.z * sx, v.y * sx + v.z * cx);
  v = vec3(v.x * cy + v.z * sy, v.y, -v.x * sy + v.z * cy);

  float persp = uFocal / (uFocal - v.z);
  p = vec2(0.5 + v.x * persp, 0.5 + v.y * uAspect * persp);

  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
  gl_PointSize = max(aSize * uWidthPx * mix(uStartScale, 1.0, e) * persp, 1.0);
  vAlpha = uOpacity * (1.0 - clamp((local - uFadeAfter) / uFade, 0.0, 1.0));
}
`

export const fragmentShader = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  float aa = max(fwidth(r), 1e-3);
  float a = vAlpha * (1.0 - smoothstep(1.0 - aa, 1.0, r));
  if (a <= 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
`
