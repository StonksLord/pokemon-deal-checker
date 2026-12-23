// Small, dependency-free helpers shared by the CSS card and the WebGL card.
import type { VerdictCode } from '../../api/types'

/** Pokémon cards are 63 × 88 mm. */
export const CARD_ASPECT = 63 / 88

export const VERDICT_VAR: Record<VerdictCode, string> = {
  good_deal: '--good',
  fair: '--fair',
  suspiciously_cheap: '--suspicious',
  overpriced: '--overpriced',
}

export function cardLabel(name: string, setName?: string | null, number?: string | null): string {
  const tail = [setName, number ? `#${number}` : null].filter(Boolean).join(' ')
  return tail ? `${name}, ${tail}` : name
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

let webglSupport: boolean | null = null
export function hasWebGL(): boolean {
  if (webglSupport !== null) return webglSupport
  try {
    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      webglSupport = false
    } else {
      const c = document.createElement('canvas')
      webglSupport = !!(c.getContext('webgl2') || c.getContext('webgl'))
    }
  } catch {
    webglSupport = false
  }
  return webglSupport
}

const FONT = 'ui-sans-serif, system-ui, -apple-system, "SF Pro Display", "Segoe UI", Roboto, sans-serif'

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width <= maxWidth || !line) line = next
    else { lines.push(line); line = w }
  }
  if (line) lines.push(line)
  return lines
}

/**
 * Draws the "image not available yet" card face: a graphite foil card with the name, set and
 * number typeset like a museum label. Used as a WebGL texture (the CSS card mirrors it in DOM).
 */
export function drawPlaceholderFace(name: string, setName?: string | null, number?: string | null): HTMLCanvasElement {
  const W = 756, H = 1056
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) return c

  // Body: deep graphite with a cool sheen from the top-left.
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#2a2f3d'); bg.addColorStop(0.45, '#161922'); bg.addColorStop(1, '#0c0e14')
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.36, 0, W * 0.5, H * 0.36, W * 0.75)
  glow.addColorStop(0, 'rgba(142,162,255,0.20)'); glow.addColorStop(1, 'rgba(142,162,255,0)')
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H)

  // Fine guilloché lines (bright enough for the foil shader to catch).
  ctx.save()
  ctx.globalAlpha = 0.09
  ctx.strokeStyle = '#c9d2ff'
  ctx.lineWidth = 1.4
  for (let i = -H; i < W + H; i += 18) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - H * 0.7, H); ctx.stroke()
  }
  ctx.restore()

  // Inner frame.
  const inset = 34
  ctx.strokeStyle = 'rgba(210,218,240,0.38)'
  ctx.lineWidth = 3
  roundRect(ctx, inset, inset, W - inset * 2, H - inset * 2, 26); ctx.stroke()
  ctx.strokeStyle = 'rgba(210,218,240,0.14)'
  ctx.lineWidth = 1.5
  roundRect(ctx, inset + 14, inset + 14, W - (inset + 14) * 2, H - (inset + 14) * 2, 18); ctx.stroke()

  // Emblem: concentric rings with a horizontal band.
  const cx = W / 2, cy = H * 0.36, r = W * 0.2
  const ring = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
  ring.addColorStop(0, 'rgba(235,240,255,0.85)'); ring.addColorStop(1, 'rgba(150,165,210,0.5)')
  ctx.strokeStyle = ring
  ctx.lineWidth = 6
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx - r * 0.26, cy); ctx.moveTo(cx + r * 0.26, cy); ctx.lineTo(cx + r, cy); ctx.stroke()
  ctx.lineWidth = 5
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2); ctx.stroke()

  // Name: as large as fits in up to 3 lines.
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#f3f4f7'
  const maxW = W - 150
  let size = 76
  let lines: string[] = []
  for (; size >= 40; size -= 4) {
    ctx.font = `700 ${size}px ${FONT}`
    lines = wrap(ctx, name, maxW)
    if (lines.length <= 3 && lines.every((l) => ctx.measureText(l).width <= maxW)) break
  }
  lines = lines.slice(0, 3)
  let y = H * 0.62
  for (const l of lines) { ctx.fillText(l, cx, y); y += size * 1.12 }

  // Hairline divider + set / number.
  y += 6
  ctx.strokeStyle = 'rgba(210,218,240,0.35)'
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(cx - 60, y); ctx.lineTo(cx + 60, y); ctx.stroke()
  y += 52
  ctx.fillStyle = '#c3c8d6'
  const meta = [setName, number ? `#${number}` : null].filter(Boolean).join('  ·  ')
  if (meta) {
    ctx.font = `500 34px ${FONT}`
    for (const l of wrap(ctx, meta, maxW).slice(0, 2)) { ctx.fillText(l, cx, y); y += 42 }
  }

  // Footer note.
  ctx.fillStyle = '#8b91a2'
  ctx.font = `500 25px ${FONT}`
  ctx.fillText('IMAGE NOT AVAILABLE YET'.split('').join('\u200A'), cx, H - inset - 44)
  return c
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** The printed back for a card (owner-supplied photos in public/card-backs/, kept out of git). One place to
 *  choose, so vintage backs can be added later by era (owner's note: some vintage cards differ). */
export function cardBackUrl(language: string | null | undefined): string {
  return language === 'ja' ? '/card-backs/ja.jpg' : '/card-backs/en.jpg'
}
