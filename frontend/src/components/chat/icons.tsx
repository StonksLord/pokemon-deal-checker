import { useEffect, useState } from 'react'
// Inline stroke icons for the chat shell (no external assets). Decorative (aria-hidden); meaning is
// always carried by adjacent text (verdicts show text + icon, SPEC §10).
import type { VerdictCode } from '../../api/types'

const PATHS = {
  check: <path d="M20 6 9 17l-5-5" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.4 2.4 4.8-5" />
    </>
  ),
  equalCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12h7" />
    </>
  ),
  alertTriangle: (
    <>
      <path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4M12 17h.01" />
    </>
  ),
  arrowUpCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16.5v-9M8.2 11.2 12 7.5l3.8 3.7" />
    </>
  ),
  alertOctagon: (
    <>
      <path d="M8.2 2.8h7.6l5.4 5.4v7.6l-5.4 5.4H8.2l-5.4-5.4V8.2Z" />
      <path d="M12 8v4.5M12 16h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.8h.01" />
    </>
  ),
  dot: <circle cx="12" cy="12" r="3.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  arrowUp: <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />,
  arrowRight: <path d="M5 12h14M13 5.5l6.5 6.5-6.5 6.5" />,
  history: <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4M3.5 3.8v4.6h4.6M12 7.5V12l3 2" />,
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  loader: (
    <>
      <circle cx="6" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="18" cy="12" r="1.6" />
    </>
  ),
  fill: <path d="M20 5v7a3 3 0 0 1-3 3H5M9 11l-4 4 4 4" />,
  clipboard: (
    <>
      <rect x="6" y="4.5" width="12" height="16" rx="2" />
      <path d="M9.5 4.5V3.8a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v.7M9 10h6M9 14h4" />
    </>
  ),
  cards: <rect x="6" y="3.5" width="12" height="17" rx="1.8" />,
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className ? `dc-icon ${className}` : 'dc-icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}

export const VERDICT_ICON: Record<VerdictCode, IconName> = {
  good_deal: 'checkCircle',
  fair: 'equalCircle',
  suspiciously_cheap: 'alertTriangle',
  overpriced: 'arrowUpCircle',
}

export const VERDICT_TONE: Record<VerdictCode, string> = {
  good_deal: 'good',
  fair: 'fair',
  suspiciously_cheap: 'suspicious',
  overpriced: 'overpriced',
}

/** History rows only carry the verdict label; map it back to a code for the icon and tint. */
export function verdictFromLabel(label: string | null): VerdictCode | null {
  if (!label) return null
  const l = label.toLowerCase()
  if (l.startsWith('good')) return 'good_deal'
  if (l.startsWith('fair')) return 'fair'
  if (l.startsWith('suspicious')) return 'suspiciously_cheap'
  if (l.startsWith('overpriced')) return 'overpriced'
  return null
}


/** Icon that crossfades with a slight blur when `name` changes (state change made visible). */
export function SwapIcon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  const [shown, setShown] = useState(name)
  const [leaving, setLeaving] = useState<IconName | null>(null)
  if (shown !== name) {
    setLeaving(shown)
    setShown(name)
  }
  useEffect(() => {
    if (!leaving) return
    const t = window.setTimeout(() => setLeaving(null), 220)
    return () => window.clearTimeout(t)
  }, [leaving])
  return (
    <span className={`dc-swap${className ? ` ${className}` : ''}`} style={{ width: size, height: size }}>
      {leaving && (
        <span className="dc-swap__out" key={`out-${leaving}`}>
          <Icon name={leaving} size={size} />
        </span>
      )}
      <span className={leaving ? 'dc-swap__in' : undefined} key={`in-${shown}`}>
        <Icon name={shown} size={size} />
      </span>
    </span>
  )
}
