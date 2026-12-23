// Mirrors backend/app/api/schemas.py and services/price_check.py. Money is always a string.

export type ProductType = 'raw' | 'graded' | 'sealed'
export type Language = 'en' | 'ja'
export type Currency = 'MYR' | 'AUD'
export type Condition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG' | 'unknown'

export interface PriceCheckRequest {
  product_type: ProductType
  language: Language
  tcgdex_id?: string
  tcgplayer_id?: string
  variant?: string
  condition?: Condition
  grading_company?: string
  grade?: string
  asking_price: string
  price_basis: 'total' | 'each'
  currency: Currency
  shipping?: string
  extra_fees?: string
  quantity?: number
}

export interface Item {
  name: string
  set_name: string | null
  number: string | null
  language: Language
  variant: string | null
  image_url: string | null
  image_placeholder: boolean
  tcgdex_id?: string
  /** What was priced (critique F2): "PSA 10", "Near Mint", "Sealed", "Condition not given". */
  priced_as?: string
  product_type?: 'raw' | 'graded' | 'sealed'
  grade?: string | null
  grading_company?: string | null
  condition?: string | null
  set_id?: string | null
  rarity?: string | null
  /** graded only: the set's release year, for the slab label (decision 28) */
  release_year?: string | null
  /** graded only: printed set code, e.g. PFL (decision 28) */
  set_code?: string | null
}

export interface VerdictCutoffs {
  suspicious_min: string
  good_min: string
  overpriced_max: string
}

export type VerdictCode = 'suspiciously_cheap' | 'good_deal' | 'fair' | 'overpriced'

export interface PricedResult {
  status: 'priced'
  item: Item
  verdict: {
    code: VerdictCode
    label: string
    deal_pct: string
    deal_pct_display: string
    cutoffs: VerdictCutoffs // from backend/config/verdict.toml, for drawing the gauge
  }
  currency: Currency
  market_price: { unit_source: { amount: string; currency: string }; unit: string; total: string; quantity: number }
  total_cost: { total: string; asking_total: string; shipping: string; extra_fees: string }
  price_source: {
    name: string
    field: string
    updated_at: string
    age_hours: number
    fetched_at: string
    from_saved_copy: boolean
    condition_basis: string
  }
  exchange_rate: { from: string; to: string; rate: string; date: string; source: string }
  confidence: { level: 'high' | 'medium' | 'low'; reason: string; all_reasons: string[] }
  notes: string[]
}

export interface NeedsChoiceResult {
  status: 'needs_choice'
  question: string
  options: { value: string; label: string }[]
}

export interface UnpriceableResult {
  status: 'unpriceable'
  message: string
  reason: string
  item: Item | null
}

export type PriceCheckResult = PricedResult | NeedsChoiceResult | UnpriceableResult

export interface CardCandidate {
  tcgdex_id: string
  name: string
  set_id: string
  set_name: string
  number: string
  image_url: string | null
}

export interface CardSearchResult {
  query_type: 'code' | 'name'
  candidates: CardCandidate[]
  notes: string[]
}

export interface SealedCandidate {
  tcgplayer_id: string
  name: string
  set_name: string | null
}

export interface SealedSearchResult {
  query_used: string
  candidates: SealedCandidate[]
  notes: string[]
}

export interface QuestionOption {
  value: string
  label: string
  image_url?: string | null
}

export interface PendingQuestion {
  field: string
  question: string
  options: QuestionOption[]
  allow_text: boolean
}

export interface ChatResult extends PricedResult {
  /** summary is null while the AI is still writing it (pending: fetched via explainCheck) */
  explanation: { summary: string | null; written_by_ai: boolean; pending?: boolean }
  checks_before_buying: string[]
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  kind: 'text' | 'question' | 'result' | 'error'
  text: string
  payload: ChatResult | PendingQuestion | null
}

export interface DealCheck {
  id: number
  title: string
  status: 'awaiting_answer' | 'priced' | 'unpriceable' | 'rejected' | 'error'
  created_at: string
  pending: PendingQuestion | null
  messages: ChatMessage[]
}

export interface CheckSummary {
  id: number
  title: string
  status: DealCheck['status']
  verdict: string | null
  created_at: string
  /** The card behind a priced check (null otherwise), for the recent-cards strip. */
  card?: {
    name: string
    set_name: string | null
    number: string | null
    image_url: string | null
    verdict_code: VerdictCode
    /** F14: what you'd pay, display strings from the price check */
    total_cost?: string | null
    currency?: string | null
    /** decision 28: graded checks show as small slabs */
    grading_company?: string | null
    grade?: string | null
  } | null
}

export interface CheckList {
  checks: CheckSummary[]
  ai_usage_today: { calls: number; spent_usd: string; daily_budget_usd: string; percent_used?: number }
}
