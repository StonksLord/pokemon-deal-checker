// Decision 28: the graded slab, built around the 3D card. Lives in the lazy three.js chunk.
// Parts (front to back): clear shell (custom shader: edge bevel, glare, traced light, sheen), label in
// its pocket, grey insert with windows for card and label, dark backing behind the card.
// The build: insert grows out from behind the card and comes forward, label slides into its pocket,
// shell closes from the camera, light runs round the edge, one sheen crosses the face.
import * as THREE from 'three'
import { drawSlabLabel } from './slabLabelCanvas'
import type { SlabPlay, SlabSpec } from './slabLabel'
import {
  CARD_H, CARD_W, CARD_Y, LABEL_H, LABEL_W, LABEL_Y, PSA_LOGO_URL, SLAB_CLEAR, SLAB_DEPTH, SLAB_H, SLAB_RADIUS,
  SLAB_W,
} from './slabGeometry'

export type { SlabPlay, SlabSpec }

function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0, path: THREE.Path = new THREE.Shape()) {
  const x = cx - w / 2, y = cy - h / 2
  path.moveTo(x + r, y)
  path.lineTo(x + w - r, y)
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false)
  path.lineTo(x + w, y + h - r)
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false)
  path.lineTo(x + r, y + h)
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false)
  path.lineTo(x, y + r)
  path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false)
  return path
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const expoOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x))
const quartOut = (x: number) => 1 - Math.pow(1 - x, 4)
const quintOut = (x: number) => 1 - Math.pow(1 - x, 5)
const cubicOut = (x: number) => 1 - Math.pow(1 - x, 3)
const smooth = (x: number) => x * x * (3 - 2 * x)

// ------------------------------------------------------------------ shell shader

const shellVertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const shellFragment = /* glsl */ `
  uniform vec2 uHalf;
  uniform float uRadius;
  uniform float uClear;
  uniform float uOpacity;
  uniform vec2 uPointer;   // 0..1 over the slab
  uniform float uGlare;
  uniform float uTrace;    // 0..1 progress of the light running round the edge (0 = off)
  uniform float uTraceOn;
  uniform float uSheen;    // 0..1 progress of the sweep (0 = off)
  uniform float uDark;
  varying vec2 vPos;
  float sdRound(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  void main() {
    float d = -sdRound(vPos, uHalf, uRadius);          // distance inside the edge
    float aa = fwidth(d);
    float inside = smoothstep(0.0, aa, d);
    // bevel: a bright band right at the edge and a softer one just inside it
    float bevel = (1.0 - smoothstep(0.0, 0.035, d)) * 0.75 + (1.0 - smoothstep(0.03, 0.09, d)) * 0.18;
    // the ridge where the clear border meets the insert
    float ridge = smoothstep(uClear - 0.012, uClear, d) * (1.0 - smoothstep(uClear, uClear + 0.012, d)) * 0.28;
    vec2 uv = vPos / (uHalf * 2.0) + 0.5;
    vec2 g = (uv - uPointer) * vec2(1.0, 1.6);
    float glare = exp(-dot(g, g) * 22.0) * uGlare * 0.08; // a reflection on the plastic, never a haze over the card
    // light running round the edge: angle around the centre vs progress
    float ang = atan(vPos.x, vPos.y) / 6.2831853 + 0.5;  // 0 at the bottom, clockwise from the top
    float lead = uTrace;
    float dist = mod(lead - ang + 1.0, 1.0);
    float trail = (1.0 - smoothstep(0.0, 0.3, dist)) * step(dist, 0.5) * uTraceOn;
    float trace = trail * (1.0 - smoothstep(0.0, 0.14, d)) * 1.6;
    // one diagonal sweep across the face
    float s = (uv.x * 0.55 + uv.y * 0.45) - (uSheen * 1.6 - 0.3);
    float sheen = exp(-s * s * 90.0) * step(0.001, uSheen) * (1.0 - step(0.999, uSheen)) * 0.32;
    float a = 0.01 + bevel + ridge + glare + trace + sheen;
    vec3 col = vec3(1.0);
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * inside * uOpacity * mix(0.75, 1.0, uDark));
  }
`

// ------------------------------------------------------------------ the slab

export class Slab {
  readonly group = new THREE.Group()
  private insert = new THREE.Group()
  private label: THREE.Mesh | null = null
  private labelMat: THREE.MeshBasicMaterial | null = null
  private shell = new THREE.Group()
  private shellMat: THREE.ShaderMaterial
  private sideMat: THREE.MeshBasicMaterial
  private disposables: { dispose: () => void }[] = []

  constructor(spec: SlabSpec, pointer: THREE.Vector2) {
    const hasLabel = !!spec.label

    // Insert: light grey frame with windows, pivoting on the card so it can grow out from behind it.
    const inW = SLAB_W - SLAB_CLEAR * 2, inH = SLAB_H - SLAB_CLEAR * 2
    const frame = roundedRect(inW, inH, SLAB_RADIUS - SLAB_CLEAR * 0.6, 0, -CARD_Y) as THREE.Shape
    const cardWin = roundedRect(CARD_W + 0.06, CARD_H + 0.06, CARD_W * 0.05 + 0.03, 0, 0, new THREE.Path())
    frame.holes.push(cardWin)
    if (hasLabel) frame.holes.push(roundedRect(LABEL_W + 0.04, LABEL_H + 0.04, 0.03, 0, LABEL_Y - CARD_Y, new THREE.Path()))
    const frameGeo = new THREE.ShapeGeometry(frame, 12)
    const frameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#c3c6cb') })
    const frameMesh = new THREE.Mesh(frameGeo, frameMat)
    // a darker lip just inside the card window, so the well reads as recessed
    const lip = roundedRect(CARD_W + 0.06, CARD_H + 0.06, CARD_W * 0.05 + 0.03) as THREE.Shape
    lip.holes.push(roundedRect(CARD_W + 0.012, CARD_H + 0.012, CARD_W * 0.05 + 0.006, 0, 0, new THREE.Path()))
    const lipGeo = new THREE.ShapeGeometry(lip, 12)
    const lipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8e9298') })
    const lipMesh = new THREE.Mesh(lipGeo, lipMat)
    lipMesh.position.z = -0.03
    const backGeo = new THREE.PlaneGeometry(inW, inH)
    const backMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#777b82') })
    const back = new THREE.Mesh(backGeo, backMat)
    back.position.set(0, -CARD_Y, -0.1)
    this.insert.add(back, lipMesh, frameMesh)
    this.insert.position.set(0, CARD_Y, 0.03)
    this.group.add(this.insert)
    this.disposables.push(frameGeo, frameMat, lipGeo, lipMat, backGeo, backMat)

    // Label in its pocket.
    if (spec.label) {
      const labelText = spec.label
      const canvas = drawSlabLabel(labelText, null)
      const tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      // redraw with the real logo once it has loaded (usually before the label slides in)
      const logo = new Image()
      logo.onload = () => {
        if (this.disposed) return
        drawSlabLabel(labelText, logo, canvas)
        tex.needsUpdate = true
      }
      logo.src = PSA_LOGO_URL
      const geo = new THREE.PlaneGeometry(LABEL_W, LABEL_H)
      this.labelMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true })
      this.label = new THREE.Mesh(geo, this.labelMat)
      this.label.position.set(0, LABEL_Y, 0.02)
      this.group.add(this.label)
      this.disposables.push(tex, geo, this.labelMat)
    }

    // Shell: clear front face + its thickness.
    const outline = roundedRect(SLAB_W, SLAB_H, SLAB_RADIUS) as THREE.Shape
    const faceGeo = new THREE.ShapeGeometry(outline, 16)
    this.shellMat = new THREE.ShaderMaterial({
      vertexShader: shellVertex,
      fragmentShader: shellFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uHalf: { value: new THREE.Vector2(SLAB_W / 2, SLAB_H / 2) },
        uRadius: { value: SLAB_RADIUS },
        uClear: { value: SLAB_CLEAR },
        uOpacity: { value: 1 },
        uPointer: { value: pointer },
        uGlare: { value: 0.6 },
        uTrace: { value: 0 },
        uTraceOn: { value: 0 },
        uSheen: { value: 0 },
        uDark: { value: 1 },
      },
    })
    const face = new THREE.Mesh(faceGeo, this.shellMat)
    face.position.z = SLAB_DEPTH / 2
    face.renderOrder = 5
    const sideGeo = new THREE.ExtrudeGeometry(outline, { depth: SLAB_DEPTH, bevelEnabled: false, curveSegments: 16 })
    sideGeo.translate(0, 0, -SLAB_DEPTH / 2)
    const capMat = new THREE.MeshBasicMaterial({ visible: false })
    this.sideMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false })
    const side = new THREE.Mesh(sideGeo, [capMat, this.sideMat])
    side.renderOrder = 4
    this.shell.add(side, face)
    this.group.add(this.shell)
    this.disposables.push(faceGeo, this.shellMat, sideGeo, capMat, this.sideMat)
  }

  setDark(dark: boolean) {
    this.shellMat.uniforms.uDark.value = dark ? 1 : 0
  }

  /** Pose the slab `p` seconds into its build (Infinity = finished). `speed` > 1 for the short version. */
  update(p: number, speed: number, traceOn: boolean, glare: number) {
    const t = p * speed
    const u = this.shellMat.uniforms
    u.uGlare.value = glare

    // 1. insert grows out from behind the card, then comes forward around it
    const a = expoOut(clamp01(t / 0.55))
    const sx = THREE.MathUtils.lerp((CARD_W - 0.1) / (SLAB_W - SLAB_CLEAR * 2), 1, a)
    const sy = THREE.MathUtils.lerp((CARD_H - 0.1) / (SLAB_H - SLAB_CLEAR * 2), 1, a)
    this.insert.scale.set(sx, sy, 1)
    this.insert.position.z = THREE.MathUtils.lerp(-0.09, 0.03, quartOut(clamp01((t - 0.22) / 0.38)))
    this.insert.visible = t > 0

    // 2. label slides down into its pocket
    if (this.label && this.labelMat) {
      const b = clamp01((t - 0.35) / 0.6)
      const slide = cubicOut(b) // gentle enough that the slide itself is seen
      this.label.position.y = LABEL_Y + (1 - slide) * 0.45
      this.label.position.z = 0.02 + (1 - slide) * 0.2
      this.labelMat.opacity = smooth(clamp01(b / 0.3))
      this.label.visible = b > 0
    }

    // 3. shell closes from the camera
    const c = clamp01((t - 0.75) / 0.55)
    const close = quintOut(c)
    this.shell.position.z = (1 - close) * 1.6
    this.shell.scale.setScalar(1 + 0.05 * (1 - close))
    // the edges glow a little brighter while the shell travels, so its arrival reads
    u.uOpacity.value = smooth(clamp01(c / 0.4)) * (1 + 0.9 * (1 - close))
    this.sideMat.opacity = 0.22 * smooth(clamp01(c / 0.5))
    this.shell.visible = c > 0

    // a soft press as it seals (in and back, no overshoot)
    const press = clamp01((t - 1.18) / 0.26)
    this.group.position.z = -Math.sin(Math.PI * press) * 0.03

    // 4. light runs round the edge, then one sheen crosses the face
    const d = clamp01((t - 1.2) / 0.7)
    u.uTrace.value = cubicOut(d)
    u.uTraceOn.value = traceOn && d > 0 && d < 1 ? Math.sin(Math.PI * d) : 0
    const e = clamp01((t - (traceOn ? 1.45 : 1.2)) / 0.65)
    u.uSheen.value = e > 0 && e < 1 ? e : 0
  }

  /** seconds the build takes at speed 1 (it plays at 0.8, so about 2.6 s) */
  static readonly DURATION = 2.1

  private disposed = false
  dispose() {
    this.disposed = true
    for (const d of this.disposables) d.dispose()
  }
}
