// Past checks as a list, grouped by day (decision 27: shown on the History page).
import type { CheckList, CheckSummary } from '../../api/types'
import { slabFrame, withSlab } from '../stage/SlabThumb'
import { Icon, VERDICT_ICON, VERDICT_TONE, verdictFromLabel, type IconName } from './icons'

const STATUS: Record<CheckSummary['status'], { label: string; icon: IconName; tone: string }> = {
  awaiting_answer: { label: 'Needs your answer', icon: 'dot', tone: 'accent' },
  priced: { label: 'Priced', icon: 'checkCircle', tone: 'fair' },
  unpriceable: { label: "Can't price", icon: 'info', tone: 'muted' },
  rejected: { label: 'Not checked', icon: 'info', tone: 'muted' },
  error: { label: 'Error', icon: 'alertOctagon', tone: 'overpriced' },
}

export function statusMeta(status: CheckSummary['status'], verdict: string | null) {
  const code = verdictFromLabel(verdict)
  if (code) return { label: verdict as string, icon: VERDICT_ICON[code], tone: VERDICT_TONE[code] }
  return STATUS[status]
}

export function shortDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** F14: "Today", "Yesterday", or "Mon 21 Dec", for the history's day headings. */
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Earlier'
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(now) - day(d)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

function byDay(checks: CheckSummary[]) {
  const groups: { label: string; checks: CheckSummary[] }[] = []
  for (const c of checks) {
    const label = dayLabel(c.created_at)
    const last = groups[groups.length - 1]
    if (last?.label === label) last.checks.push(c)
    else groups.push({ label, checks: [c] })
  }
  return groups
}

function shortVerdict(label: string) {
  // "Suspiciously cheap: check authenticity first" → "Suspiciously cheap" in a list row.
  return label.split(':')[0]
}

export function HistoryList({
  checks,
  busy,
  activeId = null,
  onOpenCheck,
}: {
  checks: CheckSummary[]
  busy: boolean
  activeId?: number | null
  onOpenCheck: (id: number, from: HTMLElement | null) => void
}) {
  return (
    <div className="dc-history">
      {byDay(checks).map((g, gi) => (
        <section key={`${gi}-${g.label}`} className="dc-history-day" aria-label={g.label}>
          <h2 className="dc-caps dc-history-day-title">{g.label}</h2>
          <ul className="dc-history-list">
            {g.checks.map((c) => {
              const m = statusMeta(c.status, c.verdict)
              const card = c.card
              const where = card && [card.set_name, card.number && `#${card.number}`].filter(Boolean).join(' ')
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className="dc-history-item"
                    aria-current={c.id === activeId ? 'true' : undefined}
                    disabled={busy}
                    onClick={(e) => onOpenCheck(c.id, e.currentTarget.querySelector<HTMLElement>('.dc-history-thumb'))}
                  >
                    <span
                      className="dc-history-thumb"
                      aria-hidden="true"
                      data-empty={!card || undefined}
                      {...slabFrame(!!card?.grading_company)}
                    >
                      {card &&
                        withSlab(
                          card,
                          card.image_url && (
                            <img src={card.image_url} alt="" loading="lazy" decoding="async" draggable={false} />
                          ),
                        )}
                    </span>
                    <span className="dc-history-text">
                      <span className="dc-history-title">{c.title}</span>
                      {where && <span className="dc-history-where">{where}</span>}
                      <span className="dc-history-meta">
                        <span className={`dc-history-status dc-tone-${m.tone}`}>
                          <Icon name={m.icon} size={14} />
                          {shortVerdict(m.label)}
                        </span>
                        {card?.total_cost && card.currency ? (
                          <span className="dc-history-price tabular">
                            <span className="dc-history-cur">{card.currency}</span> {card.total_cost}
                          </span>
                        ) : (
                          <time className="dc-faint tabular dc-history-time" dateTime={c.created_at}>
                            {/* the day is in the heading; the row only needs the time */}
                            {new Date(c.created_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                          </time>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Today's AI spend, as a share of the daily budget (exact figures for screen readers). */
export function UsageLine({ usage }: { usage: CheckList['ai_usage_today'] }) {
  return (
    <footer className="dc-usage" data-high={(usage.percent_used ?? 0) >= 70 || undefined}>
      <span className="dc-caps">AI budget today</span>
      <span className="tabular">
        {(usage.percent_used ?? 0) < 1 ? 'Under 1% used' : `${usage.percent_used}% used`}
      </span>
      <span className="dc-sr tabular">
        (US${usage.spent_usd} of US${usage.daily_budget_usd}, {usage.calls} calls)
      </span>
    </footer>
  )
}
