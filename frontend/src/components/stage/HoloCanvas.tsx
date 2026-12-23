// Lazy-loaded WebGL card (pulls in three.js). CardStage renders this only for md/lg with WebGL.
import { useEffect, useRef } from 'react'
import type { VerdictCode } from '../../api/types'
import { VERDICT_VAR } from './cardMeta'
import { HoloScene } from './holoScene'
import type { SlabPlay, SlabSpec } from './slabLabel'

export interface HoloCanvasProps {
  imageUrl: string | null
  name: string
  setName?: string | null
  number?: string | null
  language?: string | null
  verdict?: VerdictCode
  reducedMotion: boolean
  slab?: SlabSpec | null
  slabPlay?: SlabPlay
  onReady: () => void
  onFail: (why: string) => void
}

export default function HoloCanvas(props: HoloCanvasProps) {
  const { imageUrl, name, setName, number, language = null, verdict, reducedMotion, slab = null, slabPlay = 'full' } = props
  const slabKey = slab ? JSON.stringify(slab) : ''
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<HoloScene | null>(null)
  const cbRef = useRef({ onReady: props.onReady, onFail: props.onFail })
  useEffect(() => { cbRef.current = { onReady: props.onReady, onFail: props.onFail } })

  // Renderer lifecycle + input + observers.
  useEffect(() => {
    const host = hostRef.current
    const box = host?.closest<HTMLElement>('.cs-box')
    const stage = host?.closest<HTMLElement>('.cs')
    if (!host || !box || !stage) return
    // A fresh canvas per mount: a disposed (force-lost) context can't be reused, e.g. under StrictMode.
    const canvas = document.createElement('canvas')
    canvas.className = 'cs-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    host.appendChild(canvas)
    let scene: HoloScene
    try {
      scene = new HoloScene(canvas, reducedMotion, {
        onReady: () => cbRef.current.onReady(),
        onFail: (why) => cbRef.current.onFail(why),
      })
    } catch {
      canvas.remove()
      cbRef.current.onFail('webgl')
      return
    }
    sceneRef.current = scene

    const layout = () => {
      const b = box.getBoundingClientRect()
      const c = canvas.getBoundingClientRect()
      scene.setLayout({ cardW: b.width, cardH: b.height, canvasW: c.width, canvasH: c.height, cardTop: b.top - c.top })
    }
    layout()
    const ro = new ResizeObserver(layout)
    ro.observe(box)

    const io = new IntersectionObserver(([entry]) => scene.setVisible(entry.isIntersecting))
    io.observe(stage)

    const local = (e: PointerEvent) => {
      const b = box.getBoundingClientRect()
      return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height] as const
    }
    const onMove = (e: PointerEvent) => {
      const [u, v] = local(e)
      scene.pointer(u, v, true)
    }
    const onEnd = () => scene.pointer(0.5, 0.5, false)
    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerdown', onMove)
    stage.addEventListener('pointerleave', onEnd)
    const onUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse') onEnd() }
    stage.addEventListener('pointerup', onUp)
    stage.addEventListener('pointercancel', onEnd)

    // Phone tilt, only where no permission prompt is needed (never on iOS 13+).
    let onOrient: ((e: DeviceOrientationEvent) => void) | null = null
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent
    const coarse = window.matchMedia?.('(pointer: coarse)').matches
    if (!reducedMotion && coarse && DOE && typeof DOE.requestPermission !== 'function') {
      let base: [number, number] | null = null
      onOrient = (e) => {
        if (e.beta == null || e.gamma == null) return
        if (!base) base = [e.beta, e.gamma]
        const clamp = (n: number) => Math.max(-1, Math.min(1, n))
        scene.orientation(clamp((e.gamma - base[1]) / 22), clamp((e.beta - base[0]) / 22))
      }
      window.addEventListener('deviceorientation', onOrient)
    }

    return () => {
      ro.disconnect()
      io.disconnect()
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerdown', onMove)
      stage.removeEventListener('pointerleave', onEnd)
      stage.removeEventListener('pointercancel', onEnd)
      stage.removeEventListener('pointerup', onUp)
      if (onOrient) window.removeEventListener('deviceorientation', onOrient)
      scene.dispose()
      canvas.remove()
      sceneRef.current = null
    }
  }, [reducedMotion])

  // Graded slab (decision 28). Set before the face so the build can wait for the card to land.
  useEffect(() => {
    sceneRef.current?.setSlab(slab, slabPlay)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slabKey, slabPlay, reducedMotion])

  // Card face.
  useEffect(() => {
    sceneRef.current?.setFace({ imageUrl, name, setName, number, language })
  }, [imageUrl, name, setName, number, language, reducedMotion])

  // Verdict tint + light/dark.
  useEffect(() => {
    const scene = sceneRef.current
    const host = hostRef.current
    if (!scene || !host) return
    const mq = window.matchMedia?.('(prefers-color-scheme: light)')
    const apply = () => {
      const css = getComputedStyle(host)
      const rim = verdict ? toRgb(css.getPropertyValue(VERDICT_VAR[verdict]).trim()) : null
      const spot = toRgb(css.getPropertyValue('--accent').trim()) ?? '#c9a75a'
      scene.setTheme({ dark: !mq?.matches, rim, spot })
    }
    apply()
    mq?.addEventListener('change', apply)
    return () => mq?.removeEventListener('change', apply)
  }, [verdict, reducedMotion])

  return <div ref={hostRef} className="cs-canvas-host" aria-hidden="true" />
}


/** three.js can't parse oklch()/color-mix(); let the browser resolve any CSS colour to rgb(). */
function toRgb(value: string): string | null {
  if (!value) return null
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const ctx = c.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#000'
    ctx.fillStyle = value // ignored if the browser can't parse it
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return `rgb(${r}, ${g}, ${b})`
  } catch {
    return null
  }
}
