// Find a sealed product by name ("phantasmal flames ETB"). Each NEW search spends
// Pokemon Price Tracker credits, so it only runs when the user taps Find.
import { useState } from 'react'
import { ApiError, searchSealed } from '../api/client'
import type { Language, SealedCandidate, SealedSearchResult } from '../api/types'

export function SealedSearch({
  language,
  selected,
  onSelect,
}: {
  language: Language
  selected: SealedCandidate | null
  onSelect: (c: SealedCandidate | null) => void
}) {
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SealedSearchResult | null>(null)

  async function run() {
    if (q.trim().length < 2) return
    setLoading(true)
    setError(null)
    onSelect(null)
    try {
      setResult(await searchSealed(q.trim(), language))
    } catch (e) {
      setResult(null)
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  if (selected) {
    return (
      <div className="selected-card">
        <div className="placeholder mini" aria-hidden="true">
          <span>{selected.name}</span>
        </div>
        <div>
          <strong>{selected.name}</strong>
          {selected.set_name && <div className="muted">{selected.set_name}</div>}
          <button type="button" onClick={() => onSelect(null)}>
            Change product
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="card-search">
      <div className="field">
        <label htmlFor="sealed-search-input">Sealed product name</label>
        <div className="search-row">
          <input
            id="sealed-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void run()
              }
            }}
            placeholder="e.g. phantasmal flames ETB"
            aria-describedby="sealed-search-hint"
          />
          <button type="button" onClick={() => void run()} disabled={loading}>
            {loading ? 'Searching…' : 'Find'}
          </button>
        </div>
        <small id="sealed-search-hint" className="muted">
          Include the set and the product type (ETB, booster box, booster bundle…). Each new search uses 10 of your 100
          free daily price-data credits; repeating a search the same day is free.
        </small>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result?.notes.map((n) => (
        <p key={n} className="muted" aria-live="polite">
          {n}
        </p>
      ))}
      {result && result.candidates.length > 0 && (
        <>
          <p>Which product is it? Tap one.</p>
          <ul className="sealed-list">
            {result.candidates.map((c) => (
              <li key={c.tcgplayer_id}>
                <button type="button" onClick={() => onSelect(c)}>
                  <span>{c.name}</span>
                  {c.set_name && <span className="muted">{c.set_name}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
