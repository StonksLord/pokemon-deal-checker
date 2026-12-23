// GLSL for the card stage. Kept as plain strings so they ship inside the lazy three.js chunk.

const COMMON = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Soft, slightly pastel spectrum (real foil is never fully saturated).
vec3 spectrum(float t) {
  vec3 c = 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  return mix(vec3(0.8), c, 0.85);
}
float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - halfSize + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
`

export const cardVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewW = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

/**
 * Holographic foil: an iridescent band pattern whose phase follows view angle + pointer,
 * fine glitter that twinkles as the card turns, and a pointer-tracking specular glare.
 * The foil is luminance-masked and blended multiplicatively-additive so art stays readable.
 */
export const cardFragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uPointer;   // glare centre in card uv (0..1)
uniform vec2 uTilt;      // normalised tilt (-1..1): x = yaw, y = pitch
uniform float uTime;
uniform float uFoil;     // overall foil strength
uniform float uGlare;    // glare strength
uniform vec3 uRim;       // verdict tint (linear)
uniform float uRimStrength;
uniform vec2 uHalf;      // card half size (world)
uniform float uRadius;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vViewW;
${COMMON}
void main() {
  vec3 base = texture2D(uMap, vUv).rgb;
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));

  // View-dependent phase: how the light "rolls" across the foil as the card turns.
  float facing = clamp(dot(normalize(vNormalW), normalize(vViewW)), 0.0, 1.0);
  vec2 ang = uTilt + (uPointer - 0.5) * 0.55;

  vec2 p = vUv - 0.5;
  float n = vnoise(vUv * vec2(5.0, 7.0)) + 0.5 * vnoise(vUv * vec2(17.0, 23.8));
  float diag = dot(p, normalize(vec2(1.0, 1.35)));
  float phase = diag * 1.9 + ang.x * 0.85 - ang.y * 0.6 + n * 0.22 + (1.0 - facing) * 1.4;
  vec3 rainbow = spectrum(phase);

  // Travelling bright bands (like light catching etched foil).
  float bands = pow(0.5 + 0.5 * sin(diag * 22.0 + ang.x * 7.0 + ang.y * 5.0 + n * 2.6), 2.0);
  float sweep = exp(-pow((diag - (ang.x * 0.55 - ang.y * 0.35)) * 2.6, 2.0));

  // Foil mask: strongest on mid/bright art, weak in deep shadows and on near-white text panels.
  float mask = smoothstep(0.03, 0.45, lum) * (1.0 - 0.55 * smoothstep(0.75, 0.98, lum));
  float sheen = uFoil * mask * (0.35 + 0.65 * bands) * (0.45 + 0.85 * sweep);

  vec3 col = base;
  // Tinted "dodge": brightens with colour proportional to the underlying art.
  // Hue shift that is roughly energy-neutral, plus brightening only inside the travelling sweep.
  col += col * (rainbow - 0.66) * sheen * 1.6;
  col += col * rainbow * sheen * sweep * 0.9;

  // Glitter: sparse cells that flash as the angle changes.
  vec2 g = vUv * vec2(110.0, 153.6);
  vec2 cell = floor(g);
  vec2 f = fract(g) - 0.5;
  float r = hash12(cell);
  vec2 jitter = vec2(hash12(cell + 7.1), hash12(cell + 3.7)) - 0.5;
  float dotShape = smoothstep(0.32, 0.0, length(f - jitter * 0.4));
  float tw = pow(0.5 + 0.5 * sin(r * 61.0 + ang.x * 18.0 - ang.y * 13.0 + uTime * 0.8), 10.0);
  float star = dotShape * step(0.86, r) * tw;
  col += star * uFoil * (0.25 + 0.75 * mask) * mix(vec3(1.0), rainbow, 0.6) * 0.9;

  // Specular glare that tracks the pointer (soft core + wide halo).
  vec2 gp = (vUv - uPointer) * vec2(1.0, 1.39);
  float d2 = dot(gp, gp);
  float glare = exp(-d2 * 14.0) * 0.55 + exp(-d2 * 3.0) * 0.18;
  col += glare * uGlare * vec3(1.0, 0.98, 0.95) * (0.6 + 0.4 * facing);

  // Rim: a whisper of verdict light along the edges, like a lit display case.
  vec2 wp = (vUv - 0.5) * 2.0 * uHalf;
  float sd = sdRoundRect(wp, uHalf, uRadius);
  float rim = exp(sd * 26.0); // sd <= 0 inside; 1 at the edge
  col += uRim * rim * uRimStrength * 0.35;

  // Gentle falloff when turned away from the light (keeps the 3D read).
  col *= 0.86 + 0.14 * facing;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** Soft rounded-rect halo behind the card, tinted by the verdict. */
export const auraFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform vec2 uHalf;
uniform vec2 uPlaneHalf;
uniform float uRadius;
varying vec2 vUv;
${COMMON}
void main() {
  vec2 p = (vUv - 0.5) * 2.0 * uPlaneHalf;
  float d = sdRoundRect(p, uHalf, uRadius);
  float a = exp(-max(d, 0.0) * 3.4) * 0.8 + exp(-max(d, 0.0) * 11.0) * 0.5;
  gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0) * uStrength);
  #include <colorspace_fragment>
}
`

/** Elliptical contact shadow on the "floor" of the case. */
export const shadowFragment = /* glsl */ `
uniform float uStrength;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float d = length(p);
  float a = pow(1.0 - smoothstep(0.0, 1.0, d), 2.2);
  gl_FragColor = vec4(uColor, a * uStrength);
  #include <colorspace_fragment>
}
`

export const simpleVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/** Faded mirror image of the card on the glossy floor. */
export const reflectionVertex = /* glsl */ `
varying vec2 vUv;
varying float vWorldY;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldY = wp.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

export const reflectionFragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uStrength;
uniform float uFloorY;
uniform float uFade;
varying vec2 vUv;
varying float vWorldY;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb;
  float t = clamp(1.0 - (uFloorY - vWorldY) / uFade, 0.0, 1.0);
  gl_FragColor = vec4(c, t * t * uStrength);
  #include <colorspace_fragment>
}
`
