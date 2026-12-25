// The result: the card first, then the verdict in words, then the numbers, quietly.
// Every number shown here is a backend field rendered as-is (CLAUDE.md core rule).
import { useEffect, useId, useRef, useState } from 'react'
import { storage } from '../../platform/storage'
import type { ChatResult } from '../../api/types'
import type { ChatResult as Result } from '../../api/types'
import { CardStage } from '../stage/CardStage'
import { slabLabel, type SlabPlay, type SlabSpec } from '../stage/slabLabel'
import { ConfidenceChip, VerdictIcon } from './icons'
import { PriceGauge } from './PriceGauge'
import { ResultDetails } from './ResultDetails'
import { LANGUAGE_NAME, formatUpdated, readDealPct } from './format'
import './result.css'

const DISCLAIMER = "This app can't confirm a card is genuine; it only points out things to check."

/** Where the number came from, always visible (PRODUCT.md positioning: named source + date + rate). */
/** Where the number came from, always visible (PRODUCT.md positioning: named source + date + rate).
 *  It also carries the required US/EU note, once (critique F8). */
function SourceLine({ result }: { result: ChatResult }) {
  const { price_source: ps, exchange_rate: fx } = result
  const source = ps.name.replace(/\s*\(via [^)]*\)\s*$/, '')
  const market = /cardmarket/i.test(ps.name) ? 'EU' : /tcgplayer|ebay|fanatics/i.test(ps.name) ? 'US' : null
  const { age } = formatUpdated(ps.updated_at, ps.age_hours)
  return (
    <p className="rv-source">
      <span>
        {source}
        {market && ` (${market} marketplace)`}
        {age && `, updated ${age}`}
        {ps.from_saved_copy && <span className="rv-source__warn"> (saved copy, may be out of date)</span>}
      </span>
      <span className="tabular">
        1 {fx.from} = {fx.rate} {fx.to}
      </span>
      <span>Local prices in Malaysia and Australia can differ.</span>
    </p>
  )
}

/** Graded results sit in a slab (decision 28): PSA with its label, other graders the plain case. */
export function slabFor(item: Result['item']): SlabSpec | null {
  if (item.product_type !== 'graded' || !item.grading_company) return null
  return {
    company: item.grading_company,
    label: item.grading_company === 'PSA' ? slabLabel({ ...item, grade: item.grade ?? null }) : null,
  }
}

/** The slab build is a reward, not chrome: it plays in full every time a graded check opens, whether
 *  fresh or reopened from History (owner, 2026-12-24). Reduced motion still shows it finished. */
const SLAB_PLAY: Record<string, SlabPlay> = { full: 'full', short: 'full', minimal: 'full', none: 'full' }

export function ResultView({ result, entrance = 'full' }: { result: ChatResult; entrance?: string }) {
  const { item, verdict } = result
  const checksId = useId()
  const pct = readDealPct(verdict.deal_pct_display)
  // The card lands first: the reveal waits for it, at most 500 ms (critique F1).
  const [cardReady, setCardReady] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setCardReady(true), 500)
    return () => window.clearTimeout(t)
  }, [])
  // the summary blurs in only if it arrived after the numbers (not when it came with them)
  const summaryWasPending = useRef(!!result.explanation.pending)
  if (result.explanation.pending) summaryWasPending.current = true
  // "Suspiciously cheap: check authenticity first" -> short label large, the instruction beneath (F29).
  const [verdictHead, ...rest] = verdict.label.split(': ')
  const verdictTail = rest.length ? rest.join(': ').replace(/^./, (ch) => ch.toUpperCase()) + '.' : null
  // Remember ticked checklist items per result (F6).
  const tickKey = `ticks:${item.tcgdex_id ?? item.name}:${result.price_source.fetched_at}`
  const [ticks, setTicks] = useState<string[]>(() => storage.get<string[]>(tickKey, []))
  const toggle = (c: string) => {
    const next = ticks.includes(c) ? ticks.filter((t) => t !== c) : [...ticks, c]
    setTicks(next)
    storage.set(tickKey, next)
  }
  const langAttr = item.language === 'ja' ? 'ja' : undefined
  const meta = [
    item.set_name,
    item.number && `#${item.number}`,
    LANGUAGE_NAME[item.language] ?? item.language,
    item.variant,
    item.priced_as,
  ].filter(Boolean) as string[]

  return (
    <article
      className={`rv rv--${verdict.code}`}
      aria-label={`Price check result: ${item.name}`}
      data-card-ready={cardReady || undefined}
    >
      <div className="rv-layout">
      <div className="rv-hero">
        <CardStage
          imageUrl={item.image_url}
          name={item.name}
          setName={item.set_name}
          number={item.number}
          language={item.language}
          verdict={verdict.code}
          size="md"
          onCardReady={() => setCardReady(true)}
          slab={slabFor(item)}
          slabPlay={SLAB_PLAY[entrance] ?? 'full'}
        />
      </div>

      <div className="rv-label">
        <header className="rv-id">
          <h2 className="rv-id__name" lang={langAttr}>
            {item.name}
          </h2>
          <ul className="rv-id__meta" aria-label="Card details">
            {meta.map((m, i) => (
              <li key={`${i}-${m}`} lang={i === 0 ? langAttr : undefined} className={m.startsWith('#') ? 'code' : undefined}>
                {m}
              </li>
            ))}
          </ul>
        </header>

        <section className="rv-verdict" aria-label="Verdict">
          <p className="rv-verdict__label">
            <VerdictIcon code={verdict.code} />
            <span>{verdictHead}</span>
          </p>
          {verdictTail && <p className="rv-verdict__tail">{verdictTail}</p>}
          <p className="rv-pct">
            {pct.direction === 'at' ? (
              <span className="rv-pct__dir">At the market price</span>
            ) : (
              <>
                <span className="rv-pct__num tabular">{pct.digits}%</span>
                <span className="rv-pct__dir">{pct.direction} market</span>
              </>
            )}
          </p>
          {result.confidence.level === 'low' && (
            <p className="rv-verdict__caveat">
              <ConfidenceChip level="low" /> <span>{result.confidence.reason}</span>
            </p>
          )}
        </section>

        <PriceGauge result={result} />

        <SourceLine result={result} />


        {result.confidence.level !== 'low' && (
          <div className="rv-confidence">
            <ConfidenceChip level={result.confidence.level} />
            <p className="rv-confidence__reason">{result.confidence.reason}</p>
          </div>
        )}

        {result.checks_before_buying.length > 0 ? (
          <section className="rv-checks" aria-labelledby={checksId}>
            <h3 id={checksId} className="rv-caps">
              Before you buy
            </h3>
            {verdict.code === 'suspiciously_cheap' && <p className="rv-disclaimer rv-disclaimer--lead">{DISCLAIMER}</p>}
            <ul className="rv-checks__list">
              {result.checks_before_buying.map((c) => (
                <li key={c}>
                  <label className="rv-checks__item">
                    <input type="checkbox" checked={ticks.includes(c)} onChange={() => toggle(c)} />
                    <span>{c}</span>
                  </label>
                </li>
              ))}
            </ul>
            {verdict.code !== 'suspiciously_cheap' && <p className="rv-disclaimer">{DISCLAIMER}</p>}
          </section>
        ) : (
          <p className="rv-disclaimer">{DISCLAIMER}</p>
        )}

        <figure className="rv-summary" aria-busy={result.explanation.pending || undefined}>
          <figcaption className="rv-caps">{result.explanation.written_by_ai ? 'AI summary' : 'Summary'}</figcaption>
          {result.explanation.pending || result.explanation.summary === null ? (
            // the numbers are already final; only the words are on their way (Doherty threshold)
            <p className="rv-summary__pending" role="status">
              <span className="rv-summary__line" aria-hidden="true" />
              <span className="rv-summary__line rv-summary__line--short" aria-hidden="true" />
              <span className="rv-sr">Writing a short explanation…</span>
            </p>
          ) : (
            <blockquote
              className={`rv-summary__text${summaryWasPending.current ? ' rv-summary__text--arrived' : ''}`}
              key={result.explanation.summary}
            >
              <p className={summaryOpen ? undefined : 'rv-clamp'}>{result.explanation.summary}</p>
              {!summaryOpen && result.explanation.summary.length > 160 && (
                <button type="button" className="rv-more" onClick={() => setSummaryOpen(true)}>
                  More
                </button>
              )}
            </blockquote>
          )}
        </figure>

        <ResultDetails result={result} />

      </div>
      </div>
    </article>
  )
}
