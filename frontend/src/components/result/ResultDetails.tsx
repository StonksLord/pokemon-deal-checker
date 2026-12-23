import type { CSSProperties } from 'react'
import type { ChatResult } from '../../api/types'
import { formatUpdated, groupDigits } from './format'

// Plain words for the backend's price basis codes (critique F16).
const BASIS: Record<string, string> = {
  general: 'Any condition (no condition-specific price exists)',
  near_mint: 'Near Mint',
  graded: 'This grade, from recent sales',
  sealed: 'Sealed product',
}

/** Everything behind the numbers, collapsed by default ("details on demand"). */
export function ResultDetails({ result, style }: { result: ChatResult; style?: CSSProperties }) {
  const { currency, market_price: mp, total_cost: tc, price_source: ps, exchange_rate: fx } = result
  const updated = formatUpdated(ps.updated_at, ps.age_hours)
  // the US/EU note is already shown once under the figures (critique F8)
  const notes = result.notes.filter((n) => !/^Market prices come from US and EU/.test(n))
  const money = (a: string) => `${currency} ${groupDigits(a)}`

  return (
    <details className="rv-details" style={style}>
      <summary>
        <span className="rv-details__title-text">Details</span>
        <span className="rv-details__peek">Cost breakdown and notes</span>
        <svg className="rv-details__chev" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M4 6l4 4 4-4" />
        </svg>
      </summary>

      <div className="rv-details__body">
        {ps.from_saved_copy && (
          <p className="rv-warn" role="note">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M12 3.4l9.3 16.1a.9.9 0 0 1-.8 1.4H3.5a.9.9 0 0 1-.8-1.4z" />
              <path d="M12 9.5v4.6M12 17.2v.1" />
            </svg>
            This price comes from a saved copy, not a fresh lookup, so it may be out of date.
          </p>
        )}

        <h3 className="rv-caps rv-details__title">Price source</h3>
        <dl className="rv-dl">
          <div>
            <dt>Source</dt>
            <dd>{ps.name.replace(/\s*\(via [^)]*\)\s*$/, '')}</dd>
          </div>
          {/via ([^)]*)\)/.test(ps.name) && (
            <div>
              <dt>Data from</dt>
              <dd>{ps.name.match(/via ([^)]*)\)/)![1]}</dd>
            </div>
          )}
          <div>
            <dt>Source price</dt>
            <dd className="tabular">
              {mp.unit_source.currency} {groupDigits(mp.unit_source.amount)}
            </dd>
          </div>
          <div>
            <dt>Updated</dt>
            <dd>
              <time dateTime={ps.updated_at}>{updated.date}</time>
              {updated.age && <span className="rv-dl__sub"> · {updated.age}</span>}
            </dd>
          </div>
          <div>
            <dt>Exchange rate</dt>
            <dd className="tabular">
              <span className="rv-nowrap">
                1 {fx.from} = {fx.rate} {fx.to}
              </span>{' '}
              · <span className="rv-nowrap">{fx.source}</span> · <span className="rv-nowrap">{fx.date}</span>
            </dd>
          </div>
          {ps.condition_basis && (
            <div>
              <dt>Priced as</dt>
              <dd>{BASIS[ps.condition_basis] ?? ps.condition_basis}</dd>
            </div>
          )}
        </dl>

        <h3 className="rv-caps rv-details__title">Cost breakdown</h3>
        <dl className="rv-dl rv-dl--money">
          <div>
            <dt>Asking price</dt>
            <dd className="tabular">{money(tc.asking_total)}</dd>
          </div>
          <div>
            <dt>Shipping</dt>
            <dd className="tabular">{money(tc.shipping)}</dd>
          </div>
          <div>
            <dt>Extra fees</dt>
            <dd className="tabular">{money(tc.extra_fees)}</dd>
          </div>
          <div className="rv-dl__total">
            <dt>Total cost</dt>
            <dd className="tabular">{money(tc.total)}</dd>
          </div>
          {mp.quantity > 1 && (
            <>
              <div>
                <dt>Quantity</dt>
                <dd className="tabular">{mp.quantity}</dd>
              </div>
              <div>
                <dt>Market price each</dt>
                <dd className="tabular">{money(mp.unit)}</dd>
              </div>
            </>
          )}
        </dl>

        {notes.length > 0 && (
          <>
            <h3 className="rv-caps rv-details__title">Notes</h3>
            <ul className="rv-notes">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  )
}
