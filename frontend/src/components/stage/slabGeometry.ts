// Decision 28: one set of slab measurements, shared by the 3D slab, the CSS fallback and the History
// thumbnails. World units match holoScene (card 2.5 wide). Proportions measured from the owner's
// straight-on reference photos: slab ≈ 0.62 as wide as tall, card low in the case with even side and
// bottom margins, label pocket across the top.

export const CARD_W = 2.5
export const CARD_H = (CARD_W * 88) / 63

export const SLAB_W = 3.2
export const SLAB_H = 5.16
export const SLAB_RADIUS = 0.14
/** clear plastic between the shell's outer edge and the grey insert */
export const SLAB_CLEAR = 0.07
export const SLAB_DEPTH = 0.2

/** centre of the card inside the slab (slab centred on 0,0) */
export const CARD_Y = -SLAB_H / 2 + 0.33 + CARD_H / 2

export const LABEL_W = 2.78
export const LABEL_H = LABEL_W / 3.3 // red outer edge, measured from the owner's close-ups
const CARD_TOP = CARD_Y + CARD_H / 2
export const LABEL_Y = CARD_TOP + 0.26 + LABEL_H / 2

/** Boxes as percentages of the slab (for the CSS versions): left, top, width, height. */
function pct(cx: number, cy: number, w: number, h: number) {
  return {
    left: ((cx - w / 2 + SLAB_W / 2) / SLAB_W) * 100,
    top: ((SLAB_H / 2 - (cy + h / 2)) / SLAB_H) * 100,
    width: (w / SLAB_W) * 100,
    height: (h / SLAB_H) * 100,
  }
}
export const CARD_BOX = pct(0, CARD_Y, CARD_W, CARD_H)
export const LABEL_BOX = pct(0, LABEL_Y, LABEL_W, LABEL_H)
export const SLAB_ASPECT = SLAB_W / SLAB_H

/** Label layout, as fractions of the label (measured from the owner's close-ups of real labels). */
export const LABEL_SPEC = {
  red: '#e0412f', // orange-red, not crimson
  paper: '#f7f7f4',
  ink: '#1e1e1e',
  borderX: 0.039, // of width
  borderTop: 0.095, // of height
  borderBottom: 0.1,
  textX: 0.07, // of width, left text start and right text end inset
  fontSize: 0.158, // of height; regular weight, normal width
  baselines: [0.325, 0.495, 0.66], // of height
  rightColumn: 0.2, // of width
  badge: { width: 0.142, top: 0.7, bottom: 1.0 }, // silver badge, centred, over the bottom border
} as const
/** The PSA logo the owner supplied (public/slab/, kept out of git); a drawn badge stands in without it. */
export const PSA_LOGO_URL = '/slab/psa-logo.png'
export const PSA_LOGO_ASPECT = 472 / 211
