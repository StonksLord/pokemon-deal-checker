// Chat screen shell (pure view, no fetching). screens/Chat.tsx is the container.
// Layout (docs/DESIGN.md, decision 27): the Check page and a single check. Mobile-first single column;
// ≥1024px the case file on the left and the result sticky on the right. Navigation lives in nav/AppShell.
import { useEffect, useRef, useState } from 'react'
import type { ChatResult, CheckList, DealCheck } from '../../api/types'
import { ResultView } from '../result/ResultView'
import { CaseFile } from './CaseFile'
import { Composer } from './Composer'
import { Hero } from './Hero'
import { Icon } from './icons'
import { nextEntrance, type Entrance } from './motion'
import './chat.css'

export interface ChatViewProps {
  check: DealCheck | null
  history: CheckList | null
  busy: boolean
  error: string | null
  onStart: (listingText: string) => void
  onAnswer: (value: string) => void
  onOpenCheck: (id: number) => void
  /** Repeat the last request after an error (optional). */
  onRetry?: () => void
  /** Re-open an earlier question by its field (F8). */
  onChangeAnswer?: (field: string) => void
  /** Cancel the request in flight (F10). */
  onStop?: () => void
  /** A quiet, non-error message (e.g. after Stop). */
  notice?: string | null
}

function latestResult(check: DealCheck | null): ChatResult | null {
  if (!check) return null
  for (let i = check.messages.length - 1; i >= 0; i--) {
    const m = check.messages[i]
    if (m.kind === 'result' && m.payload && 'verdict' in m.payload) return m.payload
  }
  return null
}

function Alert({ text, onRetry, busy }: { text: string; onRetry?: () => void; busy: boolean }) {
  return (
    <div role="alert" className="dc-alert">
      <Icon name="alertOctagon" size={18} />
      <div className="dc-alert-body">
        <p className="dc-alert-text">{text}</p>
        <p className="dc-alert-hint">Your listing and answers are still here.</p>
      </div>
      {onRetry && (
        <button type="button" className="dc-btn dc-btn--quiet" onClick={onRetry} disabled={busy}>
          Try again
        </button>
      )}
    </div>
  )
}

/** Where the result will appear, before there is one: a card-shaped space and one line of status. */
function EmptyCase({ check, busy }: { check: DealCheck | null; busy: boolean }) {
  const caption = busy
    ? 'Looking up the card'
    : check?.status === 'awaiting_answer'
      ? 'The card and verdict appear here once the questions are answered.'
      : 'No price for this one.'
  return (
    <div className="dc-display" data-busy={busy || undefined}>
      <div className="dc-display-card" aria-hidden="true" />
      <p className="dc-display-cap">{caption}</p>
    </div>
  )
}

export function ChatView({
  check, history, busy, error, onStart, onAnswer, onOpenCheck, onRetry, onChangeAnswer, onStop, notice,
}: ChatViewProps) {
  // a rejected bundle opens with its listing in the box, ready to trim (F26)
  const rejectedListing = (c: DealCheck | null) =>
    c?.status === 'rejected' && c.messages[0]?.role === 'user' ? c.messages[0].text : ''
  const [draft, setDraft] = useState(() => rejectedListing(check))
  const [answerDraft, setAnswerDraft] = useState('')
  const [startingText, setStartingText] = useState<string | null>(null)

  // Only a result that arrives because of something done on this page (start, answer) gets the reveal;
  // checks opened from a shelf, History or the address bar just appear.
  const actedHere = useRef(false)
  // A different check arrived (started, reopened or cleared): clear drafts. Drafts survive errors.
  const checkId = check?.id ?? null
  const [seenId, setSeenId] = useState(checkId)
  if (seenId !== checkId) {
    setSeenId(checkId)
    // a rejected bundle: put the listing back in the box so it can be trimmed to one card (F26)
    // F30: "New check" (check -> null) keeps whatever you were typing
    if (check) setDraft(rejectedListing(check))
    // a different check that this page didn't start (opened from elsewhere) never plays the reveal
    if (startingText === null) actedHere.current = false
    setAnswerDraft('')
    setStartingText(null)
  }
  if (!busy && startingText !== null) setStartingText(null)

  const start = (text: string) => {
    actedHere.current = true
    setStartingText(text)
    onStart(text)
  }
  const answer = (value: string) => {
    actedHere.current = true
    onAnswer(value)
  }

  const mode = check || busy ? 'case' : 'hero'
  const showProvisional = busy && startingText !== null
  const result = showProvisional ? null : latestResult(check)
  const shownCheck = showProvisional ? null : check
  const pending = shownCheck?.pending ?? null
  const finished = !!shownCheck && shownCheck.status !== 'awaiting_answer'

  // Keep the newest step in view as the case file grows.
  const endRef = useRef<HTMLDivElement>(null)
  // On mobile a fresh result is the climax: bring its top into view instead of the end of the page.
  const stageRef = useRef<HTMLElement>(null)
  const hasResult = !!result
  // A reopened check starts at the top; only growth of the same check (or a new answer pending) scrolls.
  const lastSeen = useRef<{ id: number | null; count: number }>({ id: null, count: 0 })
  useEffect(() => {
    const id = check?.id ?? null
    const count = check?.messages.length ?? 0
    const prev = lastSeen.current
    lastSeen.current = { id, count }
    if (mode !== 'case') return
    const reopened = id !== null && id !== prev.id && !busy
    if (reopened && prev.id !== null) {
      window.scrollTo?.({ top: 0 })
      return
    }
    if (!busy && id === prev.id && count === prev.count) return
    const desktop = window.matchMedia?.('(min-width: 1024px)').matches
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const behavior = reduce ? 'auto' : 'smooth'
    // instant: a smooth scroll would compete with the result's own reveal (motion review)
    if (hasResult && !desktop) stageRef.current?.scrollIntoView?.({ behavior: 'auto', block: 'start' })
    else endRef.current?.scrollIntoView?.({ behavior, block: 'end' })
  }, [mode, check, busy, hasResult])

  // Frequency of use: a result that just arrived gets a reveal that shrinks with use; reopened checks
  // and results already on screen never animate.
  const [entrance, setEntrance] = useState<Entrance>('none')
  const resultKey = result ? `${check?.id}:${result.price_source.fetched_at}:${result.total_cost.total}` : null
  const seenResult = useRef<{ key: string | null; checkId: number | null }>({ key: null, checkId: null })
  useEffect(() => {
    const prev = seenResult.current
    seenResult.current = { key: resultKey, checkId: check?.id ?? null }
    if (!resultKey || resultKey === prev.key) return
    setEntrance(actedHere.current ? nextEntrance() : 'none')
    actedHere.current = false
  }, [resultKey, check?.id])

  // Errors sit in the dock, next to the input that caused them, so they're always on screen (F1).
  // F4/F27: reserve the dock's real height (it grows with an error) so nothing stays hidden under it
  const dockRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = dockRef.current
    const root = document.documentElement
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => root.style.setProperty('--dock-h', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.removeProperty('--dock-h')
    }
  }, [mode])

  const alert = error ? <Alert text={error} onRetry={onRetry} busy={busy} /> : null

  return (
    <div className="dc-app" data-mode={mode} data-result={hasResult || undefined}>
      <div className="dc-body">
        {mode === 'hero' ? (
          <main className="dc-main dc-main--hero">
            <Hero
              draft={draft}
              setDraft={setDraft}
              onSubmit={start}
              busy={busy}
              alert={alert}
              recent={history?.checks ?? []}
              onOpenCheck={onOpenCheck}
            />
          </main>
        ) : (
          <>
            <main className="dc-main">
              <CaseFile
                check={shownCheck}
                startingText={showProvisional ? startingText : null}
                busy={busy}
                onAnswer={answer}
                alert={null}
                onChangeAnswer={onChangeAnswer}
                onStop={onStop}
              />
            </main>

            <section ref={stageRef} className="dc-stage" aria-label={result ? 'Result' : 'Display case'} data-has-result={!!result || undefined}>
              <div className="dc-stage-inner">
                {result ? (
                  <div className="dc-result" key={check?.id} data-entrance={entrance}>
                    <ResultView result={result} entrance={entrance} />
                  </div>
                ) : (
                  <EmptyCase check={shownCheck} busy={busy} />
                )}
              </div>
            </section>

            <div
              ref={dockRef}
              className="dc-dock"
             
              data-empty={!(alert || notice || finished || pending?.allow_text) || undefined}
              data-alert={alert || notice ? true : undefined}
            >
              {alert}
              {notice && !alert && (
                <p className="dc-notice" role="status">
                  {notice}
                </p>
              )}
              {pending?.allow_text ? (
                <Composer
                  id="dc-answer"
                  label="Your answer"
                  value={answerDraft}
                  onChange={setAnswerDraft}
                  onSubmit={answer}
                  placeholder={pending.field === 'tcgdex_id' ? 'Not listed? Type the card code, e.g. CRI EN 116/086' : 'Type your answer'}
                  submitLabel="Send"
                  disabled={busy}
                  multiline={false}
                  variant="dock"
                />
              ) : finished ? (
                <Composer
                  id="dc-listing"
                  label="Listing text"
                  value={draft}
                  onChange={setDraft}
                  onSubmit={start}
                  placeholder="Next listing…"
                  submitLabel="Check deal"
                  disabled={busy}
                  minLength={2}
                  variant="dock"
                />
              ) : null}
            </div>
          </>
        )}
        <div ref={endRef} className="dc-end" />
      </div>
    </div>
  )
}
