// Find a card by name ("mega greninja ex SIR") or by the code printed at the bottom
// of the card ("CRI EN 116/086"). The user always taps to confirm the match.
import { useState } from 'react'
import { ApiError, searchCards } from '../api/client'
import type { CardCandidate, CardSearchResult, Language } from '../api/types'

function CandidateImage({ c }: { c: CardCandidate }) {
  if (c.image_url) return <img src={c.image_url} alt="" loading="lazy" />
  return (
    <div className="placeholder mini" aria-hidden="true">
      <span>{c.name}</span>
      <small>No image yet</small>
    </div>
  )
}

export function CardSearch({
  language,
  selected,
  onSelect,
}: {
  language: Language
  selected: CardCandidate | null
  onSelect: (c: CardCandidate | null) => void
}) {
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CardSearchResult | null>(null)

  async function run() {
    if (q.trim().length < 2) return
    setLoading(true)
    setError(null)
    onSelect(null)
    try {
      const r = await searchCards(q.trim(), language)
      setResult(r)
      if (r.query_type === 'code' && r.candidates.length === 1) onSelect(r.candidates[0])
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
        <CandidateImage c={selected} />
        <div>
          <strong>{selected.name}</strong>
          <div className="muted">
            {selected.set_name} · #{selected.number}
          </div>
          <button type="button" onClick={() => onSelect(null)}>
            Change card
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="card-search">
      <div className="field">
        <label htmlFor="card-search-input">Card name or code</label>
        <div className="search-row">
          <input
            id="card-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void run()
              }
            }}
            placeholder={language === 'ja' ? 'e.g. M2 110/080' : 'e.g. mega greninja ex SIR or CRI EN 116/086'}
            aria-describedby="card-search-hint"
          />
          <button type="button" onClick={() => void run()} disabled={loading}>
            {loading ? 'Searching…' : 'Find'}
          </button>
        </div>
        <small id="card-search-hint" className="muted">
          The code is at the bottom of the card. Add the rarity (SIR, IR, HR…) or card number to a name to narrow it
          down.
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
          <p>{result.candidates.length === 1 ? 'Is this your card?' : 'Which card is it? Tap one.'}</p>
          <ul className="candidates">
            {result.candidates.map((c) => (
              <li key={c.tcgdex_id}>
                <button
                  type="button"
                  onClick={() => onSelect(c)}
                  aria-label={`${c.name}, ${c.set_name}, number ${c.number}`}
                >
                  <CandidateImage c={c} />
                  <span>{c.set_name}</span>
                  <span className="muted">#{c.number}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
