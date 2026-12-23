// Display-only helpers for the result card. They format strings the backend sent; they never
// compute prices, rates or percentages (CLAUDE.md: plain backend code does all the maths).
import type { VerdictCode, VerdictCutoffs } from '../../api/types'

/** Adds thousands separators to a decimal string without converting it to a float. */
export function groupDigits(amount: string): string {
  const neg = amount.startsWith('-')
  const [int, frac] = (neg ? amount.slice(1) : amount).split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${neg ? '-' : ''}${grouped}${frac !== undefined ? `.${frac}` : ''}`
}

export type DealDirection = 'below' | 'above' | 'at'

/**
 * Reads the backend's `deal_pct_display` text. A positive deal % means the total cost is below
 * market; a leading "-" means it is above market. The digits are shown exactly as sent.
 */
export function readDealPct(display: string): { digits: string; direction: DealDirection } {
  const trimmed = display.trim()
  const above = trimmed.startsWith('-')
  const digits = trimmed.replace(/^[-+]/, '')
  if (/^0*(\.0*)?$/.test(digits)) return { digits, direction: 'at' }
  return { digits, direction: above ? 'above' : 'below' }
}

export function dealPhrase(display: string): string {
  const { digits, direction } = readDealPct(display)
  if (direction === 'at') return 'at the market price'
  return `${digits}% ${direction} market`
}

/** Gauge range in deal %, either side of market. */
export const GAUGE_RANGE = 60

/** Gauge bands drawn from the backend's real cutoffs (verdict.toml), sent with every result. */
export function gaugeZones(c: VerdictCutoffs): { code: VerdictCode; label: string; range: string; from: number; to: number }[] {
  // Range text uses the backend's cutoff strings as-is (never recomputed numbers).
  const s = Number(c.suspicious_min), g = Number(c.good_min), o = Number(c.overpriced_max)
  const over = c.overpriced_max.replace(/^-/, '')
  const fair = over === c.good_min ? `±${c.good_min}%` : `${c.good_min}% off to ${over}% over`
  return [
    { code: 'suspiciously_cheap', label: 'Suspicious', range: `${c.suspicious_min}%+ off`, from: GAUGE_RANGE, to: s },
    { code: 'good_deal', label: 'Good deal', range: `${c.good_min}–${c.suspicious_min}% off`, from: s, to: g },
    { code: 'fair', label: 'Fair', range: fair, from: g, to: o },
    { code: 'overpriced', label: 'Overpriced', range: `${over}%+ over`, from: o, to: -GAUGE_RANGE },
  ]
}

/** Maps a deal % to a 0–100 position on the gauge: left = cheaper than market, right = dearer. */
export function gaugePosition(dealPct: string): number {
  const n = Number(dealPct)
  if (!Number.isFinite(n)) return 50
  const clamped = Math.max(-GAUGE_RANGE, Math.min(GAUGE_RANGE, n))
  return ((GAUGE_RANGE - clamped) / (2 * GAUGE_RANGE)) * 100
}

export function formatUpdated(iso: string, ageHours: number): { date: string; age: string } {
  const d = new Date(iso)
  const date = Number.isNaN(d.getTime())
    ? iso
    : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
  let age: string
  if (!Number.isFinite(ageHours) || ageHours < 0) age = ''
  else if (ageHours < 1) age = 'less than an hour ago'
  else if (ageHours < 48) age = `${Math.floor(ageHours)} hour${Math.floor(ageHours) === 1 ? '' : 's'} ago`
  else age = `${Math.floor(ageHours / 24)} days ago`
  return { date, age }
}

export const LANGUAGE_NAME: Record<string, string> = { en: 'English', ja: 'Japanese' }
