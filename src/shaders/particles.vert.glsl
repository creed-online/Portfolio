// Particle morph: noise -> name (uProgress1) -> latent (uProgress2).
// three.js ShaderMaterial injects precision, matrices and `position`.

uniform float uTime;
uniform float uProgress1;
uniform float uProgress2;
uniform float uPixelRatio;
uniform float uSize;      // point size in px at view depth 1
uniform float uNameScale; // world scale of the unit-width name target
uniform float uMotion;    // 1 = swirl + shimmer, 0 = reduced motion
uniform vec3 uNoiseExtent; // half extents of the noise volume (follows the viewport)

attribute vec3 aNoise;    // unit cube, scaled by uNoiseExtent
attribute vec3 aName;
attribute vec3 aLatent;
attribute float aRandom;
attribute float aItem;     // item index, -1 = background star
attribute vec3 aColor;     // cluster colour (items) or star colour
attribute float aEmphasis; // 1 normal, >1 highlighted, <1 dimmed (items only)

varying float vName;    // 0 = noise, 1 = name
varying float vLatent;  // 0..1 toward latent
varying float vRandom;
varying float vFlicker;
varying float vIsItem;
varying float vEmphasis;
varying vec3 vColor;

// --- 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT) ---
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// Cheap divergence-ish flow field: three decorrelated simplex samples.
vec3 flowField(vec3 p, float t) {
  vec3 q = p * 0.35 + vec3(0.0, t * 0.12, 0.0);
  return vec3(
    snoise(q),
    snoise(q + vec3(31.416, -17.7, 4.2)),
    snoise(q + vec3(-9.1, 47.2, 13.3))
  );
}

float easeInOutCubic(float t) {
  return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
}

// Per-particle staggered progress: each particle starts a bit later than the last.
float staggered(float progress, float r) {
  return easeInOutCubic(clamp((progress - r * 0.35) / 0.65, 0.0, 1.0));
}

const float PI = 3.141592653589793;

void main() {
  float isItem = step(0.0, aItem);
  float p1 = staggered(uProgress1, aRandom);
  // Items leave a little later than stars so the name scatters before the cloud forms.
  float p2 = staggered(uProgress2, mix(fract(aRandom * 7.31) * 0.6, 0.4 + fract(aRandom * 7.31) * 0.6, isItem));

  vec3 nameTarget = aName * uNameScale;
  vec3 noiseTarget = aNoise * uNoiseExtent;
  vec3 pos = mix(noiseTarget, nameTarget, p1);

  // Swirl: gentle drift while noisy, strongest mid-flight, zero once settled.
  vec3 flow = flowField(pos, uTime);
  float swirl1 = (1.0 - p1) * (0.25 + 1.6 * p1);
  float swirl2 = sin(PI * p2) * 1.4;
  // Scene C: an outward impulse from the name's centre before re-forming as the cloud.
  vec3 outward = normalize(vec3(nameTarget.xy, 0.0) + vec3(0.0, 0.0, aRandom - 0.3) + 1e-4);
  float scatter = sin(PI * p2) * (1.2 + 2.8 * aRandom) * (1.0 - 0.5 * isItem);
  pos = mix(pos, aLatent, p2);
  pos += flow * uMotion * (swirl1 * (1.0 - p2) + swirl2);
  pos += outward * scatter * uMotion;

  // Idle shimmer, tiny so the name stays crisp. Settled latent points stay still.
  float phase = aRandom * 6.2831853;
  pos += uMotion * 0.012 * (1.0 - p2) * vec3(sin(uTime * 1.3 + phase), cos(uTime * 1.1 + phase * 1.7), 0.0);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Stars shrink; item knots grow, and grow more when emphasised (2x on hover).
  float emphasisSize = clamp(aEmphasis, 1.0, 2.0);
  float latentSize = mix(0.5, 1.9 * emphasisSize, isItem);
  float size = uSize * (0.55 + aRandom * 0.9) * mix(0.9, 1.1, p1) * mix(1.0, latentSize, p2);
  gl_PointSize = clamp(size * uPixelRatio / max(-mvPosition.z, 0.1), 1.0, 64.0);

  vName = p1 * (1.0 - p2);
  vLatent = p2;
  vRandom = aRandom;
  vIsItem = isItem;
  vEmphasis = mix(1.0, aEmphasis, p2);
  vColor = aColor;
  // Noise twinkles; the settled name is steady. No twinkle with reduced motion.
  float flicker = 0.6 + 0.4 * sin(uTime * (1.5 + aRandom * 4.0) + phase * 3.0);
  vFlicker = mix(1.0, mix(flicker, 1.0, p1), uMotion);
}
