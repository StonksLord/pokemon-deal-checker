// Design preview (docs/DESIGN.md): every UI state rendered from fixtures, never fetched.
//   /preview               -> index of states + gallery (marked as sample data)
//   /preview?state=<name>  -> only that state, full page, no gallery chrome (used by screenshots)
import { useState, type ReactNode } from 'react'
import type { CheckList, DealCheck } from '../api/types'
import { CardStage } from '../components/stage/CardStage'
import { ResultView } from '../components/result/ResultView'
import { ChatView, type ChatViewProps } from '../components/chat/ChatView'
import { HistoryPage } from '../components/history/HistoryPage'
import { AppShell } from '../nav/AppShell'
import {
  CHECK_CHOOSE_CARD,
  CHECK_CURRENCY_QUESTION,
  CHECK_PRICED,
  CHECK_REJECTED,
  FAIR_JAPANESE_NO_IMAGE,
  GOOD_DEAL,
  OVERPRICED,
  CGC_9,
  OVERPRICED_PSA10_AUD,
  SUSPICIOUS,
} from './fixtures'
import './preview.css'

// PREVIEW FIXTURE: sample history and AI usage, illustrative only (not real checks or spend).
const HISTORY: CheckList = {
  // newest first, as the API returns it
  checks: [
    { id: 2, title: 'Charizard ex', status: 'awaiting_answer', verdict: null, created_at: '2026-12-23T05:01:00Z' },
    { id: 1, title: 'Mega Greninja ex', status: 'priced', verdict: 'Good deal', created_at: '2026-12-23T05:00:00Z',
      card: { name: 'Mega Greninja ex', set_name: 'Chaos Rising', number: '116', verdict_code: 'good_deal',
              image_url: 'https://assets.tcgdex.net/en/me/me04/116/high.webp', total_cost: '400.00', currency: 'MYR' } },
    { id: 3, title: 'Mega Charizard X ex', status: 'priced', verdict: 'Overpriced', created_at: '2026-12-22T11:20:00Z',
      card: { name: 'Mega Charizard X ex', set_name: 'Phantasmal Flames', number: '125', verdict_code: 'overpriced',
              image_url: 'https://assets.tcgdex.net/en/me/me02/125/high.webp', total_cost: '2,700.00', currency: 'MYR',
              grading_company: 'PSA', grade: '10' } },
    { id: 4, title: 'my whole binder', status: 'rejected', verdict: null, created_at: '2026-12-21T08:45:00Z' },
    { id: 5, title: 'メガリザードンXex', status: 'priced', verdict: 'Fair', created_at: '2026-12-20T09:10:00Z',
      card: { name: 'メガリザードンXex', set_name: 'インフェルノX', number: '110', verdict_code: 'fair', image_url: null,
              total_cost: '620.00', currency: 'AUD' } },
  ],
  ai_usage_today: { calls: 7, spent_usd: '0.0007', daily_budget_usd: '0.15' },
}

// PREVIEW FIXTURE: no checks yet.
const EMPTY_HISTORY: CheckList = { checks: [], ai_usage_today: { calls: 0, spent_usd: '0', daily_budget_usd: '0.15' } }

// PREVIEW FIXTURE: a check whose first message is still being processed.
const CHECK_BUSY: DealCheck = {
  id: 5, title: 'Pikachu ex', status: 'awaiting_answer', created_at: '2026-12-23T05:04:00Z', pending: null,
  messages: [{ id: 1, role: 'user', kind: 'text', text: 'pikachu ex SIR surging sparks 238/191 NM RM900', payload: null }],
}

const log = (name: string) => (...args: unknown[]) => console.info(`[preview] ${name}`, ...args)

function chat(overrides: Partial<ChatViewProps>): ReactNode {
  const props: ChatViewProps = {
    check: null,
    history: HISTORY,
    busy: false,
    error: null,
    onStart: log('onStart'),
    onAnswer: log('onAnswer'),
    onOpenCheck: log('onOpenCheck'),
    ...overrides,
  }
  return (
    <AppShell active={props.check ? null : 'check'}>
      <ChatView {...props} />
    </AppShell>
  )
}

function historyPage(history: CheckList): ReactNode {
  return (
    <AppShell active="history">
      <HistoryPage history={history} busy={false} error={null} onOpenCheck={log('onOpenCheck')} />
    </AppShell>
  )
}

/** PREVIEW FIXTURE flow: answer the currency question and the priced result arrives instantly, as it
 *  does in the real app with cached prices. Used to record the result reveal (motion review). */
function FlowReveal() {
  const [check, setCheck] = useState<DealCheck>(CHECK_CURRENCY_QUESTION)
  // pv-finite: the card's own looping loader shimmer runs once here, so the motion recorder (which
  // needs finite playback) can capture the new reveal. Nothing else changes.
  return (
    <div className="pv-finite">
      {chat({
        check,
        onAnswer: () =>
          setCheck({
            ...CHECK_CURRENCY_QUESTION,
            status: 'priced',
            pending: null,
            messages: [
              ...CHECK_CURRENCY_QUESTION.messages,
              { id: 5, role: 'user', kind: 'text', text: 'AUD (A$)', payload: null },
              { id: 6, role: 'assistant', kind: 'result', text: '', payload: OVERPRICED_PSA10_AUD },
            ],
          }),
      })}
    </div>
  )
}

/** PREVIEW FIXTURE flow: answer "English" and the next question appears; the answer chip that
 *  replaces the options pulses once to confirm (motion review evidence for the confirmation). */
function FlowAnswer() {
  const asking: DealCheck = {
    ...CHECK_CURRENCY_QUESTION,
    pending: CHECK_CURRENCY_QUESTION.messages[1].payload as DealCheck['pending'],
    messages: CHECK_CURRENCY_QUESTION.messages.slice(0, 2),
  }
  const [check, setCheck] = useState<DealCheck>(asking)
  return chat({ check, onAnswer: () => setCheck(CHECK_CURRENCY_QUESTION) })
}

interface PreviewState {
  name: string
  group: 'Chat' | 'History' | 'Result' | 'Card stage'
  title: string
  render: () => ReactNode
}

export const PREVIEW_STATES: PreviewState[] = [
  { name: 'chat-empty', group: 'Chat', title: 'Empty: no check, no history', render: () => chat({ history: EMPTY_HISTORY }) },
  { name: 'chat-choose-card', group: 'Chat', title: 'Question: choose a card', render: () => chat({ check: CHECK_CHOOSE_CARD }) },
  { name: 'chat-currency', group: 'Chat', title: 'Question: which currency', render: () => chat({ check: CHECK_CURRENCY_QUESTION }) },
  { name: 'chat-priced', group: 'Chat', title: 'Priced result in the chat', render: () => chat({ check: CHECK_PRICED }) },
  { name: 'chat-rejected', group: 'Chat', title: 'Rejected: bundle', render: () => chat({ check: CHECK_REJECTED }) },
  { name: 'chat-busy', group: 'Chat', title: 'Busy: waiting for the backend', render: () => chat({ check: CHECK_BUSY, busy: true }) },
  { name: 'history', group: 'History', title: 'History: recent cards, checks by day, AI budget', render: () => historyPage(HISTORY) },
  { name: 'history-empty', group: 'History', title: 'History: no checks yet', render: () => historyPage(EMPTY_HISTORY) },
  { name: 'flow-reveal', group: 'Chat', title: 'Flow: answer, then the result reveal', render: () => <FlowReveal /> },
  { name: 'flow-answer', group: 'Chat', title: 'Flow: answer, then the next question', render: () => <FlowAnswer /> },
  {
    name: 'chat-error', group: 'Chat', title: 'Error: backend unreachable',
    render: () => chat({ check: CHECK_PRICED, error: "Couldn't reach the price checker. Check your connection, then try again.", onRetry: log('onRetry') }),
  },
  { name: 'result-good', group: 'Result', title: 'Good deal', render: () => <ResultView result={GOOD_DEAL} /> },
  { name: 'result-overpriced', group: 'Result', title: 'Overpriced', render: () => <ResultView result={OVERPRICED} /> },
  { name: 'result-psa', group: 'Result', title: 'Graded PSA 10: the slab builds round the card', render: () => <ResultView result={OVERPRICED_PSA10_AUD} /> },
  { name: 'result-cgc', group: 'Result', title: 'Graded CGC 9: plain case, no label', render: () => <ResultView result={CGC_9} /> },
  { name: 'result-psa-reopened', group: 'Result', title: 'Graded PSA 10, reopened from History: builds again', render: () => <ResultView result={OVERPRICED_PSA10_AUD} entrance="none" /> },
  { name: 'result-suspicious', group: 'Result', title: 'Suspiciously cheap', render: () => <ResultView result={SUSPICIOUS} /> },
  {
    name: 'result-fair-ja-noimage', group: 'Result', title: 'Fair, Japanese, no image, low confidence',
    render: () => <ResultView result={FAIR_JAPANESE_NO_IMAGE} />,
  },
  {
    name: 'stage-image', group: 'Card stage', title: 'Card with image (lg)',
    render: () => (
      <CardStage imageUrl={GOOD_DEAL.item.image_url} name={GOOD_DEAL.item.name} setName={GOOD_DEAL.item.set_name}
        number={GOOD_DEAL.item.number} verdict={GOOD_DEAL.verdict.code} size="lg" />
    ),
  },
  {
    name: 'stage-placeholder', group: 'Card stage', title: 'No image: placeholder',
    render: () => (
      <CardStage imageUrl={null} name={FAIR_JAPANESE_NO_IMAGE.item.name} setName={FAIR_JAPANESE_NO_IMAGE.item.set_name}
        number={FAIR_JAPANESE_NO_IMAGE.item.number} verdict={FAIR_JAPANESE_NO_IMAGE.verdict.code} size="md" />
    ),
  },
  {
    name: 'stage-sm-grid', group: 'Card stage', title: 'Three small cards',
    render: () => (
      <div className="pv-sm-grid">
        {(CHECK_CHOOSE_CARD.pending?.options ?? []).map((o) => (
          <CardStage key={o.value} imageUrl={o.image_url ?? null} name={o.label} size="sm" />
        ))}
      </div>
    ),
  },
]

function currentStateName(): string | null {
  return new URLSearchParams(window.location.search).get('state')
}

export function PreviewPage() {
  const name = currentStateName()

  if (name !== null) {
    const state = PREVIEW_STATES.find((s) => s.name === name)
    if (!state) {
      return (
        <main className="pv-solo">
          <p role="alert">Unknown preview state “{name}”. <a href="/preview">See all states</a>.</p>
        </main>
      )
    }
    return (
      <main className="pv-solo" data-preview-state={state.name}>
        {state.render()}
      </main>
    )
  }

  const groups = [...new Set(PREVIEW_STATES.map((s) => s.group))]
  return (
    <div className="pv-gallery">
      <header className="pv-header">
        <h1>Design preview</h1>
        <p className="pv-banner" role="note">Design preview: sample data, not live prices</p>
        <nav aria-label="Preview states">
          {groups.map((g) => (
            <div key={g} className="pv-index-group">
              <h2>{g}</h2>
              <ul>
                {PREVIEW_STATES.filter((s) => s.group === g).map((s) => (
                  <li key={s.name}>
                    <a href={`#${s.name}`}>{s.name}</a>{' '}
                    <a className="pv-solo-link" href={`?state=${s.name}`} aria-label={`Open ${s.name} on its own`}>
                      solo
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </header>
      {PREVIEW_STATES.map((s) => (
        <section key={s.name} id={s.name} className="pv-section" aria-labelledby={`${s.name}-title`}>
          <h2 id={`${s.name}-title`}>
            <code>{s.name}</code> <span>{s.title}</span>
          </h2>
          <div className="pv-frame">{s.render()}</div>
        </section>
      ))}
    </div>
  )
}
