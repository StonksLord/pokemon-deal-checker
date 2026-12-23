import type { CSSProperties } from 'react'
import type { ChatResult } from '../../api/types'
import { GAUGE_RANGE, dealPhrase, gaugeZones, gaugePosition, groupDigits } from './format'

function Money({ currency, amount }: { currency: string; amount: string }) {
  return (
    <span className="rv-money tabular">
      <span className="rv-money__cur">{currency}</span> <span className="rv-money__amt tabular">{groupDigits(amount)}</span>
    </span>
  )
}

const toPos = (deal: number) => ((GAUGE_RANGE - deal) / (2 * GAUGE_RANGE)) * 100

/** Where the total cost sits against the market price and the verdict bands. */
export function PriceGauge({ result, style }: { result: ChatResult; style?: CSSProperties }) {
  const { currency, market_price: mp, total_cost: tc, verdict } = result
  const pos = gaugePosition(verdict.deal_pct)
  const zones = gaugeZones(verdict.cutoffs)
  const label =
    `Price gauge. Total cost ${currency} ${tc.total} is ${dealPhrase(verdict.deal_pct_display)}` +
    ` (market price ${currency} ${mp.total}). Verdict: ${verdict.label}.`

  return (
    <section className="rv-prices" style={style} aria-label="Price comparison">
      <dl className="rv-figures">
        <div className="rv-figure">
          <dt className="rv-caps">
            Market price
            {/* graded prices really are for that grade; raw prices are general, so no label there */}
            {result.item.product_type === 'graded' && result.item.priced_as ? ` (${result.item.priced_as})` : ''}
            {mp.quantity > 1 && ` × ${mp.quantity}`}
          </dt>
          <dd>
            <Money currency={currency} amount={mp.total} />
            {mp.quantity > 1 && (
              <span className="rv-figure__sub tabular">
                {currency} {groupDigits(mp.unit)} each
              </span>
            )}
          </dd>
        </div>
        <div className="rv-figure rv-figure--you">
          <dt className="rv-caps">
            <span className="rv-figure__key" aria-hidden="true" />
            Total cost
          </dt>
          <dd>
            <Money currency={currency} amount={tc.total} />
            {/* the arithmetic, from the backend's own fields (critique F15) */}
            {(Number(tc.shipping) > 0 || Number(tc.extra_fees) > 0) && (
              <span className="rv-figure__sum tabular">
                {groupDigits(tc.asking_total)}
                {Number(tc.shipping) > 0 && ` + ${groupDigits(tc.shipping)} postage`}
                {Number(tc.extra_fees) > 0 && ` + ${groupDigits(tc.extra_fees)} fees`}
              </span>
            )}
          </dd>
        </div>
      </dl>

      <div className="rv-gauge" role="img" aria-label={label} style={{ '--pos': `${pos}%` } as CSSProperties}>
        <span className="rv-gauge__you" aria-hidden="true">
          You
        </span>
        <div className="rv-gauge__track" aria-hidden="true">
          {zones.map((z) => (
            <span
              key={z.code}
              className={`rv-gauge__zone${z.code === verdict.code ? ' is-active' : ''}`}
              style={{ left: `${toPos(z.from)}%`, width: `${toPos(z.to) - toPos(z.from)}%` }}
            />
          ))}
          <span className="rv-gauge__market" />
          <span className="rv-gauge__needle" />
        </div>
        <div className="rv-gauge__labels" aria-hidden="true">
          {zones.map((z, i) => (
            <span
              key={z.code}
              className={z.code === verdict.code ? 'is-active' : undefined}
              style={
                i === 0
                  ? { left: 0 }
                  : i === zones.length - 1
                    ? { right: 0 }
                    : { left: `${(toPos(z.from) + toPos(z.to)) / 2}%`, transform: 'translateX(-50%)' }
              }
            >
              <span className="rv-gauge__band">{z.label}</span>
              <span className="rv-gauge__range tabular">{z.range}</span>
            </span>
          ))}
        </div>
      </div>

    </section>
  )
}
