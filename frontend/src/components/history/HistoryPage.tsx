// Decision 27: the History page. The latest cards as a shelf, then every check grouped by day, then
// today's AI budget. Opening a check grows its picture into the result (expand.ts).
import type { CheckList } from '../../api/types'
import { HistoryList, UsageLine } from '../chat/HistoryList'
import { RecentShelf } from '../chat/Hero'
import { expandFrom } from '../chat/expand'
import './history.css'

export function HistoryPage({
  history,
  busy,
  error,
  onOpenCheck,
}: {
  history: CheckList | null
  busy: boolean
  error: string | null
  onOpenCheck: (id: number) => void
}) {
  const checks = history?.checks ?? []
  return (
    <main className="dc-historypage">
      <h1 className="dc-hero-title dc-historypage-title">History</h1>
      {error && (
        <p role="alert" className="dc-historypage-error">
          {error}
        </p>
      )}
      {history === null ? (
        <p className="dc-faint">Loading…</p>
      ) : checks.length === 0 ? (
        <div className="dc-historypage-empty">
          <p>No checks yet.</p>
          <p className="dc-faint">Each deal you check is kept here, so you can reopen it later.</p>
        </div>
      ) : (
        <>
          <RecentShelf checks={checks} onOpen={onOpenCheck} busy={busy} />
          <section className="dc-historypage-all" aria-labelledby="dc-all-title">
            <h2 id="dc-all-title" className="dc-sr">
              All checks
            </h2>
            <HistoryList
              checks={checks}
              busy={busy}
              onOpenCheck={(id, from) => {
                expandFrom(from)
                onOpenCheck(id)
              }}
            />
          </section>
        </>
      )}
      {history && <UsageLine usage={history.ai_usage_today} />}
    </main>
  )
}
