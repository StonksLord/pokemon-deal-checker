import type { ChatResult, VerdictCode } from '../../api/types'

// Stroke icons for the four verdicts (same shapes as the chat shell's). Always shown next to the
// verdict label, never on their own (SPEC §10: never colour alone).
export function VerdictIcon({ code }: { code: VerdictCode }) {
  const common = {
    viewBox: '0 0 24 24',
    'aria-hidden': true,
    focusable: false,
    'data-icon': code,
    className: 'rv-icon',
  } as const
  switch (code) {
    case 'good_deal':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.2 2.4 2.4 4.8-5" />
        </svg>
      )
    case 'fair':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 12h7" />
        </svg>
      )
    case 'overpriced':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16.5v-9M8.2 11.2 12 7.5l3.8 3.7" />
        </svg>
      )
    case 'suspiciously_cheap':
      return (
        <svg {...common}>
          <path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9.5v4M12 17h.01" />
        </svg>
      )
  }
}

type Level = ChatResult['confidence']['level']
const BARS: Record<Level, number> = { high: 3, medium: 2, low: 1 }
const LEVEL_TEXT: Record<Level, string> = { high: 'High', medium: 'Medium', low: 'Low' }

/** A small signal glyph plus the word, so the level never depends on the glyph. */
export function ConfidenceChip({ level }: { level: Level }) {
  const filled = BARS[level] ?? 0
  return (
    <span className={`rv-conf rv-conf--${level}`}>
      <svg className="rv-conf__bars" viewBox="0 0 14 12" aria-hidden="true" focusable="false">
        {[0, 1, 2].map((i) => (
          <rect key={i} x={i * 5} y={8 - i * 4} width="3" height={4 + i * 4} rx="0.5" className={i < filled ? 'on' : 'off'} />
        ))}
      </svg>
      Price data: {(LEVEL_TEXT[level] ?? level).toLowerCase()} confidence
    </span>
  )
}
