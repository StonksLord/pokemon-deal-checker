// Decision 28: draws the slab label. Shared by the 3D slab (as a texture) and the CSS fallback (as a
// <canvas>), so both always look the same. No three.js here.
import type { SlabLabelText } from './slabLabel'
import { LABEL_H, LABEL_SPEC, LABEL_W, PSA_LOGO_ASPECT } from './slabGeometry'

/** The label as the owner's close-ups show it: white, orange-red border (thin sides, thicker top and
 *  bottom), regular-weight black capitals at normal width, and a silver badge with the PSA logo sitting
 *  over the bottom border. `logo` is the owner's logo image; without it a drawn stand-in is used. */
export function drawSlabLabel(label: SlabLabelText, logo: HTMLImageElement | null, c = document.createElement('canvas')) {
  const S = LABEL_SPEC
  const W = 1400, H = Math.round(W / (LABEL_W / LABEL_H))
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) return c
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = S.red
  ctx.fillRect(0, 0, W, H)
  const px = S.borderX * W, pt = S.borderTop * H, pb = S.borderBottom * H
  const paper = ctx.createLinearGradient(0, pt, 0, H - pb)
  paper.addColorStop(0, '#fbfbf9'); paper.addColorStop(1, S.paper)
  ctx.fillStyle = paper
  ctx.fillRect(px, pt, W - px * 2, H - pt - pb)

  const size = S.fontSize * H
  ctx.font = `400 ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`
  ctx.fillStyle = S.ink
  ctx.textBaseline = 'alphabetic'
  // Fit a line at its natural width; squeeze a little if needed, then cut. Never wrap.
  const fit = (text: string, x: number, y: number, maxW: number, align: 'left' | 'right') => {
    if (!text) return
    const natural = ctx.measureText(text).width
    const sx = Math.max(0.85, Math.min(1, maxW / Math.max(natural, 1)))
    let shown = text
    while (shown.length > 1 && ctx.measureText(shown).width * sx > maxW) shown = shown.slice(0, -1)
    ctx.save()
    ctx.translate(align === 'left' ? x : x - ctx.measureText(shown).width * sx, y)
    ctx.scale(sx, 1)
    ctx.fillText(shown, 0, 0)
    ctx.restore()
  }
  const left = S.textX * W, right = W - S.textX * W
  const rightW = S.rightColumn * W
  const leftW = right - left - rightW - W * 0.02
  label.left.forEach((t, i) => fit(t, left, S.baselines[i] * H, leftW, 'left'))
  label.right.forEach((t, i) => fit(t, right, S.baselines[i] * H, rightW, 'right'))

  // Silver badge with the logo, centred, over the bottom border.
  const bw = S.badge.width * W, by = S.badge.top * H, bh = (S.badge.bottom - S.badge.top) * H
  const bx = W / 2 - bw / 2
  const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh)
  g.addColorStop(0, '#d9dde2'); g.addColorStop(0.35, '#b7bec7'); g.addColorStop(0.5, '#e4ebf1')
  g.addColorStop(0.65, '#b3bac3'); g.addColorStop(1, '#cfd4da')
  ctx.fillStyle = g
  ctx.fillRect(bx, by, bw, bh)
  const lw = bw * 0.84, lh = lw / PSA_LOGO_ASPECT
  const lx = W / 2 - lw / 2, ly = by + (bh - lh) / 2
  if (logo && logo.complete && logo.naturalWidth > 0) {
    ctx.drawImage(logo, lx, ly, lw, lh)
  } else {
    // stand-in: heavy blue P and A, red S
    ctx.textBaseline = 'middle'
    ctx.font = `900 ${lh * 0.95}px "Arial Black", Arial, sans-serif`
    const parts: [string, string][] = [['P', '#1e4a9c'], ['S', '#e1262d'], ['A', '#1e4a9c']]
    const widths = parts.map(([t]) => ctx.measureText(t).width)
    let x = W / 2 - widths.reduce((a, b) => a + b, 0) / 2
    parts.forEach(([t, col], i) => { ctx.fillStyle = col; ctx.fillText(t, x, ly + lh / 2); x += widths[i] })
  }
  return c
}

