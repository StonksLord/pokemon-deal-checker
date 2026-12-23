// The WebGL display case: one renderer, one card, aura, contact shadow and floor reflection.
// Lives in the lazy chunk together with three.js.
import * as THREE from 'three'
import { cardBackUrl, drawPlaceholderFace } from './cardMeta'
import {
  auraFragment, cardFragment, cardVertex, reflectionFragment, reflectionVertex, shadowFragment, simpleVertex,
} from './shaders'
import { Slab, type SlabPlay, type SlabSpec } from './slab3d'
import { CARD_H, CARD_W, CARD_Y, SLAB_H, SLAB_W } from './slabGeometry'

export interface Layout {
  /** card box size in CSS px */
  cardW: number
  cardH: number
  /** canvas size in CSS px and the card box offset inside it */
  canvasW: number
  canvasH: number
  cardTop: number
}

export interface FaceSpec {
  imageUrl: string | null
  name: string
  setName?: string | null
  number?: string | null
  /** picks the printed back (English or Japanese) */
  language?: string | null
}

interface Callbacks {
  onReady: () => void
  onFail: (why: string) => void
}

const RADIUS = CARD_W * 0.05
const DEPTH = 0.022
const MAX_TILT = 0.26 // rad (~15°)
const FLOOR_Y = -CARD_H / 2 - 0.1
const FOV = 28

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape()
  const x = -w / 2, y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x + w, y + h - r)
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false)
  s.lineTo(x + r, y + h)
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(x, y + r)
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

/** Remaps shape-space UVs (xy in world units) to 0..1 over the card. */
function normaliseUv(geo: THREE.BufferGeometry, start = 0, count = Infinity) {
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  const end = Math.min(pos.count, start + count)
  for (let i = start; i < end; i++) uv.setXY(i, pos.getX(i) / CARD_W + 0.5, pos.getY(i) / CARD_H + 0.5)
  uv.needsUpdate = true
}

function drawBack(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 358
  const ctx = c.getContext('2d')
  if (!ctx) return c
  const g = ctx.createRadialGradient(128, 160, 10, 128, 179, 220)
  g.addColorStop(0, '#2b3566'); g.addColorStop(1, '#0d1024')
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 358)
  ctx.strokeStyle = 'rgba(200,210,255,0.35)'; ctx.lineWidth = 3
  ctx.strokeRect(14, 14, 228, 330)
  ctx.beginPath(); ctx.arc(128, 179, 46, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.arc(128, 179, 14, 0, Math.PI * 2); ctx.stroke()
  return c
}

/** Damped spring, integrated per frame. */
class Spring {
  x = 0; v = 0
  k: number; c: number
  constructor(k: number, c: number) { this.k = k; this.c = c }
  step(target: number, dt: number) {
    const a = this.k * (target - this.x) - this.c * this.v
    this.v += a * dt
    this.x += this.v * dt
    return this.x
  }
}

export class HoloScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  private card = new THREE.Group()
  /** the card's own meshes; sits low in the case when there's a slab (decision 28) */
  private content = new THREE.Group()
  private aura!: THREE.Mesh
  private shadow!: THREE.Mesh
  private slab: Slab | null = null
  private slabSpecKey = ''
  private slabPlay: SlabPlay = 'none'
  /** seconds into the scene when the slab build starts; -1 = not yet, -Infinity = show it finished */
  private slabStart = -1
  /** the object the layout frames: the card, or the slab around it */
  private frameW = CARD_W
  private lastLayout: Layout | null = null
  private reflGroup = new THREE.Group()
  private reflCard: THREE.Mesh
  private frontMat: THREE.ShaderMaterial
  private reflMat: THREE.ShaderMaterial
  private auraMat: THREE.ShaderMaterial
  private shadowMat: THREE.ShaderMaterial
  private disposables: { dispose: () => void }[] = []
  private faceTex: THREE.Texture | null = null
  private backMat!: THREE.MeshBasicMaterial
  private backTex: THREE.Texture | null = null
  private backUrl = ''
  private loadToken = 0

  private raf = 0
  private running = false
  private visible = true
  private last = 0
  private time = 0
  private entranceStart = -1
  private hasFace = false
  private dark = true

  // input
  private target = { x: 0, y: 0 } // normalised -1..1 (x: yaw, y: pitch)
  private pointerUv = new THREE.Vector2(0.62, 0.3)
  private pointerTarget = new THREE.Vector2(0.62, 0.3)
  private interacting = false
  private yaw = new Spring(170, 15)
  private pitch = new Spring(170, 15)

  private canvas: HTMLCanvasElement
  private reducedMotion: boolean
  private cb: Callbacks

  constructor(canvas: HTMLCanvasElement, reducedMotion: boolean, cb: Callbacks) {
    this.canvas = canvas
    this.reducedMotion = reducedMotion
    this.cb = cb
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    canvas.addEventListener('webglcontextlost', this.onContextLost)

    this.camera.position.set(0, 0, 10)

    const shape = roundedRectShape(CARD_W, CARD_H, RADIUS)

    // Body: extruded rounded rect (caps = card back, sides = pearl edge).
    const body = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false, curveSegments: 10 })
    body.translate(0, 0, -DEPTH / 2)
    const capGroup = body.groups[0]
    normaliseUv(body, capGroup.start, capGroup.count)
    const backTex = new THREE.CanvasTexture(drawBack())
    backTex.colorSpace = THREE.SRGBColorSpace
    const backMat = new THREE.MeshBasicMaterial({ map: backTex })
    this.backMat = backMat
    const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d4d7e0') })
    this.content.add(new THREE.Mesh(body, [backMat, edgeMat]))
    this.card.add(this.content)

    // Front: the foil face.
    const front = new THREE.ShapeGeometry(shape, 10)
    normaliseUv(front)
    front.translate(0, 0, DEPTH / 2 + 0.0015)
    this.frontMat = new THREE.ShaderMaterial({
      vertexShader: cardVertex,
      fragmentShader: cardFragment,
      uniforms: {
        uMap: { value: null },
        uPointer: { value: this.pointerUv },
        uTilt: { value: new THREE.Vector2() },
        uTime: { value: 0 },
        uFoil: { value: 0.9 },
        uGlare: { value: 0.6 },
        uRim: { value: new THREE.Color('#8ea2ff') },
        uRimStrength: { value: 0.0 },
        uHalf: { value: new THREE.Vector2(CARD_W / 2, CARD_H / 2) },
        uRadius: { value: RADIUS },
      },
    })
    this.content.add(new THREE.Mesh(front, this.frontMat))
    this.scene.add(this.card)

    // Aura behind the card.
    const auraW = CARD_W * 1.9, auraH = CARD_H * 1.6
    const auraGeo = new THREE.PlaneGeometry(auraW, auraH)
    this.auraMat = new THREE.ShaderMaterial({
      vertexShader: simpleVertex,
      fragmentShader: auraFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color('#8ea2ff') },
        uStrength: { value: 0 },
        uHalf: { value: new THREE.Vector2(CARD_W / 2, CARD_H / 2) },
        uPlaneHalf: { value: new THREE.Vector2(auraW / 2, auraH / 2) },
        uRadius: { value: RADIUS },
      },
    })
    const aura = new THREE.Mesh(auraGeo, this.auraMat)
    aura.position.z = -0.6
    aura.renderOrder = -2
    this.scene.add(aura)
    this.aura = aura

    // Contact shadow.
    const shadowGeo = new THREE.PlaneGeometry(CARD_W * 1.25, 0.5)
    this.shadowMat = new THREE.ShaderMaterial({
      vertexShader: simpleVertex,
      fragmentShader: shadowFragment,
      transparent: true,
      depthWrite: false,
      uniforms: { uStrength: { value: 0 }, uColor: { value: new THREE.Color('#000000') } },
    })
    const shadow = new THREE.Mesh(shadowGeo, this.shadowMat)
    shadow.position.set(0, FLOOR_Y + 0.04, -0.3)
    shadow.renderOrder = -1
    this.scene.add(shadow)
    this.shadow = shadow

    // Floor reflection: a mirrored copy of the face (three flips winding for negative scale).
    this.reflMat = new THREE.ShaderMaterial({
      vertexShader: reflectionVertex,
      fragmentShader: reflectionFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: null },
        uStrength: { value: 0 },
        uFloorY: { value: FLOOR_Y },
        uFade: { value: CARD_H * 0.24 },
      },
    })
    this.reflCard = new THREE.Mesh(front, this.reflMat)
    this.reflGroup.scale.y = -1
    this.reflGroup.position.y = 2 * FLOOR_Y
    this.reflGroup.add(this.reflCard)
    this.scene.add(this.reflGroup)

    this.card.visible = false
    this.reflCard.visible = false

    this.disposables.push(body, front, auraGeo, shadowGeo, backTex, backMat, edgeMat,
      this.frontMat, this.reflMat, this.auraMat, this.shadowMat)

    document.addEventListener('visibilitychange', this.onVisibility)
  }

  // ---------------------------------------------------------------- public API

  setLayout(l: Layout) {
    if (l.canvasW <= 0 || l.canvasH <= 0 || l.cardW <= 0) return
    this.lastLayout = l
    this.renderer.setSize(l.canvasW, l.canvasH, false)
    // the CSS box is the card, or the whole slab when there is one
    const worldPerPx = this.frameW / l.cardW
    const visibleH = l.canvasH * worldPerPx
    const dist = visibleH / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    this.camera.aspect = l.canvasW / l.canvasH
    // Shift the camera (no rotation, so no skew) so the card sits over its CSS box.
    const offsetPx = l.canvasH / 2 - (l.cardTop + l.cardH / 2)
    this.camera.position.set(0, -offsetPx * worldPerPx, dist)
    this.camera.updateProjectionMatrix()
    this.requestRender()
  }

  /** Graded slab around the card (decision 28), or null for a bare card. `play` picks the build:
   *  full, short (frequent use) or none (reopened: shown finished). */
  setSlab(spec: SlabSpec | null, play: SlabPlay) {
    const key = spec ? JSON.stringify(spec) : ''
    if (key === this.slabSpecKey) {
      // Same slab, new entrance level (the page decides it a moment after the first render). Only
      // matters before the card has appeared; a slab already on screen never replays.
      if (play !== this.slabPlay && this.slab && !this.hasFace) {
        this.slabPlay = play
        this.slabStart = play === 'none' || this.reducedMotion ? -Infinity : -1
      }
      return
    }
    this.slabSpecKey = key
    if (this.slab) {
      this.card.remove(this.slab.group)
      this.slab.dispose()
      this.slab = null
    }
    this.slabPlay = play
    const half = this.auraMat.uniforms.uHalf.value as THREE.Vector2
    if (spec) {
      this.slab = new Slab(spec, this.pointerUv)
      this.slab.setDark(this.dark)
      this.card.add(this.slab.group)
      this.content.position.y = CARD_Y
      this.frameW = SLAB_W
      half.set(SLAB_W / 2, SLAB_H / 2)
      this.aura.scale.set(SLAB_W / CARD_W, SLAB_H / CARD_H, 1)
      this.shadow.position.y = -SLAB_H / 2 - 0.06
      this.shadow.scale.x = SLAB_W / CARD_W
      // a face that's already showing builds now; otherwise the build waits for the card to land
      this.slabStart = play === 'none' || this.reducedMotion ? -Infinity : this.hasFace ? this.time : -1
    } else {
      this.content.position.y = 0
      this.frameW = CARD_W
      half.set(CARD_W / 2, CARD_H / 2)
      this.aura.scale.set(1, 1, 1)
      this.shadow.position.y = FLOOR_Y + 0.04
      this.shadow.scale.x = 1
    }
    if (this.lastLayout) this.setLayout(this.lastLayout)
    this.requestRender()
  }

  /** The real printed back (seen during the flip-in). Keeps the drawn back if the photo isn't there. */
  private setBack(url: string) {
    if (url === this.backUrl) return
    this.backUrl = url
    const loader = new THREE.TextureLoader()
    loader.load(url, (tex) => {
      if (url !== this.backUrl) { tex.dispose(); return }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
      // the back cap is seen from behind, so mirror it to read the right way round
      tex.wrapS = THREE.RepeatWrapping
      tex.repeat.x = -1
      tex.offset.x = 1
      this.backTex?.dispose()
      this.backTex = tex
      this.backMat.map = tex
      this.backMat.needsUpdate = true
      this.requestRender()
    }, undefined, () => { /* no photo: the drawn back stays */ })
  }

  setFace(face: FaceSpec) {
    this.setBack(cardBackUrl(face.language))
    const token = ++this.loadToken
    const apply = (tex: THREE.Texture) => {
      if (token !== this.loadToken) { tex.dispose(); return }
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
      this.faceTex?.dispose()
      this.faceTex = tex
      this.frontMat.uniforms.uMap.value = tex
      this.reflMat.uniforms.uMap.value = tex
      // Placeholder faces are flatter, so let the foil play a bit more.
      this.frontMat.uniforms.uFoil.value = face.imageUrl ? 0.9 : 1.15
      this.glareScale = face.imageUrl ? 1 : 0.55
      this.hasFace = true
      this.card.visible = true
      this.reflCard.visible = true
      this.entranceStart = this.reducedMotion ? -1 : this.time
      // the slab starts building as the card settles
      if (this.slab && this.slabStart === -1) this.slabStart = this.time + 0.85
      this.cb.onReady()
      this.requestRender()
    }
    if (face.imageUrl) {
      const loader = new THREE.TextureLoader()
      loader.setCrossOrigin('anonymous')
      loader.load(face.imageUrl, apply, undefined, () => {
        if (token === this.loadToken) this.cb.onFail('texture')
      })
    } else {
      apply(new THREE.CanvasTexture(drawPlaceholderFace(face.name, face.setName, face.number)))
    }
  }

  setTheme(opts: { dark: boolean; rim: string | null; spot: string }) {
    this.dark = opts.dark
    this.slab?.setDark(opts.dark)
    const rim = opts.rim ?? opts.spot
    ;(this.auraMat.uniforms.uColor.value as THREE.Color).setStyle(rim)
    ;(this.frontMat.uniforms.uRim.value as THREE.Color).setStyle(rim)
    this.frontMat.uniforms.uRimStrength.value = opts.rim ? 0.55 : 0.18
    // light mode: a soft glow on warm white reads as a smudge, so keep it faint (critique F32)
    this.auraBase = opts.rim ? (opts.dark ? 0.42 : 0.16) : (opts.dark ? 0.32 : 0.12)
    ;(this.shadowMat.uniforms.uColor.value as THREE.Color).setStyle(opts.dark ? '#000000' : '#2b2925') // warm graphite: same hue family as the neutrals
    this.requestRender()
  }
  private auraBase = 0.3
  private glareScale = 1

  /** Pointer over the stage, in card-box-normalised coords (0..1, may exceed). */
  pointer(u: number, v: number, active: boolean) {
    if (this.reducedMotion) return
    this.interacting = active
    if (!active) { this.target.x = 0; this.target.y = 0; return }
    const cu = THREE.MathUtils.clamp(u, -0.15, 1.15)
    const cv = THREE.MathUtils.clamp(v, -0.15, 1.15)
    this.target.x = THREE.MathUtils.clamp((cu - 0.5) * 2, -1, 1)
    this.target.y = THREE.MathUtils.clamp((cv - 0.5) * 2, -1, 1)
    this.pointerTarget.set(cu, 1 - cv)
    this.wake()
  }

  /** Device tilt, already normalised to -1..1. */
  orientation(x: number, y: number) {
    if (this.reducedMotion || this.interacting) return
    this.target.x = x; this.target.y = y
    this.pointerTarget.set(0.5 + x * 0.45, 0.5 - y * 0.45)
    this.orientationActive = true
  }
  private orientationActive = false

  setVisible(v: boolean) {
    this.visible = v
    this.wake()
  }

  dispose() {
    this.stop()
    this.loadToken++
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost)
    this.faceTex?.dispose()
    this.backTex?.dispose()
    this.slab?.dispose()
    for (const d of this.disposables) d.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }

  // ---------------------------------------------------------------- loop

  private onVisibility = () => this.wake()
  private onContextLost = (e: Event) => { e.preventDefault(); this.cb.onFail('context-lost') }

  private wake() {
    const shouldRun = !this.reducedMotion && this.visible && document.visibilityState !== 'hidden'
    if (shouldRun && !this.running) {
      this.running = true
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.frame)
    } else if (!shouldRun) {
      this.stop()
      if (this.reducedMotion) this.requestRender()
    }
  }

  private stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  private pendingRender = 0
  private requestRender() {
    if (this.running) return
    if (!this.reducedMotion) { this.wake(); return }
    cancelAnimationFrame(this.pendingRender)
    this.pendingRender = requestAnimationFrame(() => { this.update(0); this.renderer.render(this.scene, this.camera) })
  }

  private frame = () => {
    if (!this.running) return
    const now = performance.now()
    const wall = (now - this.last) / 1000
    this.last = now
    // Wall-clock time (entrance/idle stay on schedule on slow GPUs); springs get a clamped step.
    this.time += Math.min(wall, 0.25)
    const dt = Math.min(wall, 1 / 30)
    this.update(dt)
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.frame)
  }

  private update(dt: number) {
    const t = this.time
    const u = this.frontMat.uniforms

    if (this.reducedMotion) {
      // A still, nicely lit card: slight fixed angle so the foil and glare read.
      this.card.rotation.set(0.04, -0.07, 0)
      this.card.position.set(0, 0, 0)
      this.card.scale.setScalar(1)
      this.pointerUv.set(0.68, 0.72)
      ;(u.uTilt.value as THREE.Vector2).set(-0.25, 0.15)
      u.uGlare.value = 0.5 * this.glareScale
      this.auraMat.uniforms.uStrength.value = this.hasFace ? this.auraBase : 0
      this.shadowMat.uniforms.uStrength.value = this.hasFace ? (this.dark ? 0.6 : 0.28) : 0
      this.reflMat.uniforms.uStrength.value = this.dark ? 0.11 : 0.06
      this.slab?.update(Infinity, 1, false, 0.45)
      this.syncReflection()
      return
    }

    // Entrance: rise + flip from the back with a small overshoot.
    let e = 1
    if (this.entranceStart >= 0) {
      e = Math.min(1, (t - this.entranceStart) / 1.25)
      if (e >= 1) this.entranceStart = -1
    }
    const c1 = 1.25, c3 = c1 + 1
    const back = 1 + c3 * Math.pow(e - 1, 3) + c1 * Math.pow(e - 1, 2) // easeOutBack
    const cubic = 1 - Math.pow(1 - e, 3)
    const entRotY = (1 - back) * -Math.PI
    const entY = (1 - cubic) * -0.9
    const entScale = 0.9 + 0.1 * cubic

    // Idle float + a slow orbit of the "light" so the foil stays alive.
    const idle = !this.interacting && !this.orientationActive
    const floatY = Math.sin(t * 1.15) * 0.045
    const idleYaw = idle ? Math.sin(t * 0.55) * 0.32 : 0
    const idlePitch = idle ? Math.sin(t * 0.43 + 1.2) * 0.22 : 0
    if (idle) this.pointerTarget.set(0.5 + Math.sin(t * 0.55) * 0.32, 0.6 + Math.cos(t * 0.43) * 0.22)

    const yaw = this.yaw.step(idle ? idleYaw : this.target.x, dt)
    const pitch = this.pitch.step(idle ? idlePitch : this.target.y, dt)

    this.card.rotation.set(pitch * MAX_TILT, yaw * MAX_TILT + entRotY, -yaw * 0.012)
    this.card.position.set(0, floatY + entY, 0)
    this.card.scale.setScalar(entScale)

    this.pointerUv.lerp(this.pointerTarget, 1 - Math.exp(-dt * 10))
    ;(u.uTilt.value as THREE.Vector2).set(yaw, pitch)
    u.uTime.value = t
    u.uGlare.value = THREE.MathUtils.lerp(u.uGlare.value as number, (this.interacting ? 0.85 : 0.5) * this.glareScale, 1 - Math.exp(-dt * 6))

    const lift = floatY + entY // higher card => lighter, wider shadow
    this.auraMat.uniforms.uStrength.value = this.hasFace ? this.auraBase * cubic * (0.92 + 0.08 * Math.sin(t * 1.7)) : 0
    this.shadowMat.uniforms.uStrength.value = this.hasFace ? (this.dark ? 0.62 : 0.3) * cubic * (1 - lift * 0.8) : 0
    this.reflMat.uniforms.uStrength.value = (this.dark ? 0.11 : 0.06) * cubic
    if (this.slab) {
      const p = this.slabStart === -Infinity ? Infinity : this.slabStart < 0 ? -1 : t - this.slabStart
      const short = this.slabPlay === 'short'
      // full build at 0.8 speed (~2.6 s): a touch slower reads as more deliberate (owner, 2026-12-23)
      this.slab.update(p, short ? 1.7 : 0.8, !short, (u.uGlare.value as number) * 1.1)
    }
    this.syncReflection()
  }

  private syncReflection() {
    this.reflCard.position.copy(this.card.position)
    this.reflCard.rotation.copy(this.card.rotation)
    this.reflCard.scale.copy(this.card.scale)
    // Hide the mirror while the face is turned away during the flip.
    // (no floor mirror under a slab: a mirrored bare card would contradict the case above it)
    this.reflCard.visible = this.hasFace && !this.slab && Math.cos(this.card.rotation.y) > 0
  }
}
