// Stage 2 test form (PLAN decision 17): find the card by name or printed code, no AI yet.
import { useState, type FormEvent } from 'react'
import { ApiError, postPriceCheck } from '../api/client'
import type {
  CardCandidate,
  Condition,
  Currency,
  Language,
  PriceCheckRequest,
  PriceCheckResult,
  ProductType,
  SealedCandidate,
} from '../api/types'
import { CardSearch } from './CardSearch'
import { SealedSearch } from './SealedSearch'
import { PriceCheckResultView } from './PriceCheckResult'

export function PriceCheckForm() {
  const [productType, setProductType] = useState<ProductType>('raw')
  const [language, setLanguage] = useState<Language>('en')
  const [card, setCard] = useState<CardCandidate | null>(null)
  const [sealed, setSealed] = useState<SealedCandidate | null>(null)
  const [condition, setCondition] = useState<Condition>('unknown')
  const [company, setCompany] = useState('PSA')
  const [grade, setGrade] = useState('10')
  const [asking, setAsking] = useState('')
  const [basis, setBasis] = useState<'total' | 'each'>('total')
  const [currency, setCurrency] = useState<Currency>('MYR')
  const [shipping, setShipping] = useState('0')
  const [fees, setFees] = useState('0')
  const [quantity, setQuantity] = useState(1)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PriceCheckResult | null>(null)

  async function submit(variant?: string) {
    if (productType !== 'sealed' && !card) {
      setResult(null)
      setError('Find and pick the card first.')
      return
    }
    if (productType === 'sealed' && !sealed) {
      setResult(null)
      setError('Find and pick the product first.')
      return
    }
    const body: PriceCheckRequest = {
      product_type: productType,
      language,
      asking_price: asking.trim(),
      price_basis: basis,
      currency,
      shipping: shipping.trim() || '0',
      extra_fees: fees.trim() || '0',
      quantity,
    }
    if (productType === 'sealed') body.tcgplayer_id = sealed!.tcgplayer_id
    else body.tcgdex_id = card!.tcgdex_id
    if (productType === 'raw') body.condition = condition
    if (productType === 'graded') Object.assign(body, { grading_company: company, grade })
    if (variant) body.variant = variant

    setLoading(true)
    setError(null)
    try {
      setResult(await postPriceCheck(body))
    } catch (e) {
      setResult(null)
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void submit()
  }

  return (
    <main className="legacy">
      <h1>Deal Checker: price engine test</h1>
      <p className="muted">Stage 2 test form. Find the card, then enter the deal. The chat comes in Stage 3.</p>
      <form onSubmit={onSubmit}>
        <label>
          Product type
          <select value={productType} onChange={(e) => setProductType(e.target.value as ProductType)}>
            <option value="raw">Raw single</option>
            <option value="graded">Graded single</option>
            <option value="sealed">Sealed</option>
          </select>
        </label>
        <label>
          Language
          <select
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value as Language)
              setCard(null)
              setSealed(null)
            }}
          >
            <option value="en">English</option>
            <option value="ja">Japanese</option>
          </select>
        </label>
        {productType === 'sealed' ? (
          <SealedSearch language={language} selected={sealed} onSelect={setSealed} />
        ) : (
          <CardSearch language={language} selected={card} onSelect={setCard} />
        )}
        {productType === 'raw' && (
          <label>
            Condition
            <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
              <option value="unknown">Not sure</option>
              <option value="NM">NM</option>
              <option value="LP">LP</option>
              <option value="MP">MP</option>
              <option value="HP">HP</option>
              <option value="DMG">DMG</option>
            </select>
          </label>
        )}
        {productType === 'graded' && (
          <>
            <label>
              Grading company
              <select value={company} onChange={(e) => setCompany(e.target.value)}>
                {['PSA', 'CGC', 'BGS', 'SGC', 'TAG', 'ACE'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Grade
              <input value={grade} onChange={(e) => setGrade(e.target.value)} required />
            </label>
          </>
        )}
        <label>
          Asking price
          <input value={asking} onChange={(e) => setAsking(e.target.value)} inputMode="decimal" required />
        </label>
        <label>
          Price is for
          <select value={basis} onChange={(e) => setBasis(e.target.value as 'total' | 'each')}>
            <option value="total">All items (total)</option>
            <option value="each">Each item</option>
          </select>
        </label>
        <label>
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            <option value="MYR">MYR</option>
            <option value="AUD">AUD</option>
          </select>
        </label>
        <label>
          Shipping
          <input value={shipping} onChange={(e) => setShipping(e.target.value)} inputMode="decimal" />
        </label>
        <label>
          Extra fees
          <input value={fees} onChange={(e) => setFees(e.target.value)} inputMode="decimal" />
        </label>
        <label>
          Quantity
          <input
            type="number"
            min={1}
            max={100}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value) || 1)}
          />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? 'Checking…' : 'Check deal'}
        </button>
      </form>

      {loading && <p aria-live="polite">Fetching prices…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!loading && !error && !result && <p className="muted">Fill in the form to check a deal.</p>}
      {result && <PriceCheckResultView result={result} onChoose={(v) => void submit(v)} />}
    </main>
  )
}
