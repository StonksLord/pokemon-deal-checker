// Decision 28: the text on a PSA-style slab label, built from our card data. PSA's own wording isn't
// available without the cert, so this follows the layout in the owner's reference photos:
//   left:  2026 POKEMON ASC EN        |  right: #271
//          MEGA DRAGONITE ex          |         GEM MT
//          MEGA ATTACK RARE           |         10
// Modern sets (2023 on) print the set code + EN; older labels print the set name (e.g. "2013 POKEMON B & W
// / CHARIZARD - HOLO / LEGENDARY TREASURES", whose series/variety wording we can't reproduce).
// No cert number, barcode or QR (owner's request).

/** Grade words as printed on the label. Sources (docs/DESIGN.md "Slab"): GEM MT from the owner's photos;
 *  9 to 1 from two secondary references (PSA's own page refuses automated reading). Half grades and 1.5
 *  weren't confirmed anywhere, so they print the number alone rather than a guessed word. */
export const PSA_GRADE_WORDS: Record<string, string> = {
  '10': 'GEM MT',
  '9': 'MINT',
  '8': 'NM-MT',
  '7': 'NM',
  '6': 'EX-MT',
  '5': 'EX',
  '4': 'VG-EX',
  '3': 'VG',
  '2': 'GOOD',
  '1': 'PR-FR',
}

export interface SlabCard {
  name: string
  set_name: string | null
  set_id?: string | null
  number: string | null
  language: 'en' | 'ja' | string
  rarity?: string | null
  release_year?: string | null
  /** printed set code, e.g. PFL (TCGdex abbreviation.official) */
  set_code?: string | null
  grade?: string | null
}

/** How the slab enters: full build, short build (frequent use), or none (shown finished). */
export type SlabPlay = 'full' | 'short' | 'none'
export interface SlabSpec {
  /** PSA, CGC, ... Only PSA gets a label for now (decision 28). */
  company: string
  label: SlabLabelText | null
}

export interface SlabLabelText {
  left: [string, string, string]
  right: [string, string, string]
}

const upper = (s: string | null | undefined) => (s ?? '').trim().toUpperCase()
/** Capitals, except the lowercase "ex" suffix, which PSA keeps ("MEGA DRAGONITE ex"). */
const cardName = (s: string) => s.trim().split(/\s+/).map((w) => (w === 'ex' ? w : w.toUpperCase())).join(' ')
/** From this year PSA labels print the set code + EN instead of the set name. */
const CODE_LABELS_FROM = 2023

export function slabLabel(card: SlabCard): SlabLabelText {
  const ja = card.language === 'ja'
  // PSA prints Japanese sets in English; our Japanese set names are Japanese text, so use the printed set
  // code (e.g. M2) instead, as on the reference "P.M. JPN. XY PROMO" label.
  const modern = !ja && !!card.set_code && Number(card.release_year) >= CODE_LABELS_FROM
  const set = ja
    ? upper(card.set_id) || upper(card.set_name)
    : modern
      ? `${upper(card.set_code)} EN`
      : upper(card.set_name)
  const line1 = [card.release_year ?? '', ja ? 'P.M. JPN.' : 'POKEMON', set].filter(Boolean).join(' ')
  const grade = (card.grade ?? '').trim()
  return {
    left: [line1, cardName(card.name), upper(card.rarity)],
    right: [card.number ? `#${card.number}` : '', PSA_GRADE_WORDS[grade] ?? '', grade],
  }
}
