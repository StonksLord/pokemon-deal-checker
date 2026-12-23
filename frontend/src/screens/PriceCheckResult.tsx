import type React from 'react'
import type { Item, PricedResult, PriceCheckResult } from '../api/types'
import { VerdictIcon } from '../components/result/icons'

function CardImage({ item }: { item: Item }) {
  if (item.image_url) {
    return <img className="card-img" src={item.image_url} alt={`${item.name} card`} />
  }
  // PLAN decision 15: placeholder until TCGdex has the image.
  return (
    <div className="card-img placeholder" role="img" aria-label={`No image yet for ${item.name}`}>
      <span>{item.name}</span>
      {item.set_name && <span>{item.set_name}</span>}
      {item.number && <span>#{item.number}</span>}
      <small>No image available yet</small>
    </div>
  )
}

export function PricedCard({ r, children }: { r: PricedResult; children?: React.ReactNode }) {
  const lang = r.item.language === 'ja' ? 'Japanese' : 'English'
  return (
    <article className="result" aria-label="Price check result">
      <CardImage item={r.item} />
      <div>
        <h2>{r.item.name}</h2>
        <p className="muted">
          {[r.item.set_name, r.item.number && `#${r.item.number}`, lang, r.item.variant].filter(Boolean).join(' · ')}
        </p>
        <p className={`verdict ${r.verdict.code}`}>
          <VerdictIcon code={r.verdict.code} /> {r.verdict.label}
          <span className="pct tabular"> ({r.verdict.deal_pct_display}% vs market)</span>
        </p>
        <dl>
          <dt>Market price</dt>
          <dd>
            {r.currency} {r.market_price.total}
            {r.market_price.quantity > 1 && ` (${r.market_price.quantity} × ${r.market_price.unit})`}
          </dd>
          <dt>Total cost</dt>
          <dd>
            {r.currency} {r.total_cost.total}{' '}
            <span className="muted">
              (price {r.total_cost.asking_total} + shipping {r.total_cost.shipping} + fees {r.total_cost.extra_fees})
            </span>
          </dd>
          <dt>Price source</dt>
          <dd>
            {r.price_source.name}: {r.market_price.unit_source.currency} {r.market_price.unit_source.amount}, updated{' '}
            {new Date(r.price_source.updated_at).toLocaleString()}
            {r.price_source.from_saved_copy && ' (saved copy)'}
          </dd>
          <dt>Exchange rate</dt>
          <dd>
            1 {r.exchange_rate.from} = {r.exchange_rate.rate} {r.exchange_rate.to} ({r.exchange_rate.source},{' '}
            {r.exchange_rate.date})
          </dd>
          <dt>Confidence</dt>
          <dd>
            <strong>{r.confidence.level}</strong>: {r.confidence.reason}
          </dd>
        </dl>
        {children}
        <ul className="notes">
          {r.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </article>
  )
}

export function PriceCheckResultView({
  result,
  onChoose,
}: {
  result: PriceCheckResult
  onChoose: (value: string) => void
}) {
  if (result.status === 'priced') return <PricedCard r={result} />
  if (result.status === 'needs_choice') {
    return (
      <section className="result" aria-live="polite">
        <p>{result.question}</p>
        <div className="choices">
          {result.options.map((o) => (
            <button key={o.value} type="button" onClick={() => onChoose(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      </section>
    )
  }
  return (
    <section className="result" aria-live="polite">
      {result.item && <CardImage item={result.item} />}
      <div>
        <h2>{result.message}</h2>
        <p>{result.reason}</p>
      </div>
    </section>
  )
}
