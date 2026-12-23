// PREVIEW FIXTURES: hand-made sample data for the /preview design page and screenshots.
// Numbers here are illustrative, NOT live prices. Image URLs are real TCGdex card images.
import type { ChatResult, DealCheck } from '../api/types'

const base = {
  status: 'priced' as const,
  currency: 'MYR' as const,
  price_source: {
    name: 'TCGplayer market price (via TCGdex)',
    field: 'pricing.tcgplayer.holofoil.marketPrice',
    updated_at: '2026-12-22T09:54:07Z',
    age_hours: 26,
    fetched_at: '2026-12-23T04:57:02Z',
    from_saved_copy: false,
    condition_basis: 'general',
  },
  exchange_rate: { from: 'USD', to: 'MYR', rate: '4.1801', date: '2026-12-23', source: 'Frankfurter' },
  notes: [
    'Your card is Near Mint, but the price used is a general market price, not one for that condition. No condition adjustment is applied.',
    'Printing: Holofoil.',
    'Market prices come from US and EU marketplaces, so local prices in Malaysia and Australia can differ.',
  ],
  checks_before_buying: [
    'Ask for clear photos of the front, back and all four corners.',
    'Check the edges and surface for whitening, scratches or dents.',
    'Compare the holo pattern and font with a card you know is real.',
    'Use a payment method with buyer protection.',
  ],
}

export const GOOD_DEAL: ChatResult = {
  ...base,
  item: {
    name: 'Mega Greninja ex', set_name: 'Chaos Rising', number: '116', language: 'en', variant: 'Holofoil',
    image_url: 'https://assets.tcgdex.net/en/me/me04/116/high.webp', image_placeholder: false,
    product_type: 'raw', condition: 'NM', priced_as: 'Near Mint',
  },
  verdict: { code: 'good_deal', label: 'Good deal', deal_pct: '17.9', deal_pct_display: '17.9', cutoffs: { suspicious_min: '40', good_min: '10', overpriced_max: '-10' } },
  market_price: { unit_source: { amount: '116.54', currency: 'USD' }, unit: '487.15', total: '487.15', quantity: 1 },
  total_cost: { total: '400.00', asking_total: '385.00', shipping: '15.00', extra_fees: '0.00' },
  confidence: { level: 'high', reason: 'Recent price from a source with plenty of sales data.', all_reasons: [] },
  explanation: {
    summary: 'Shipping is already counted, and the price comes from a well-traded TCGplayer listing, so this verdict is solid. The price is a general one, not specific to Near Mint.',
    written_by_ai: true,
  },
}

export const OVERPRICED: ChatResult = {
  ...GOOD_DEAL,
  item: {
    name: 'Mega Charizard X ex', set_name: 'Phantasmal Flames', number: '125', language: 'en', variant: 'Holofoil',
    image_url: 'https://assets.tcgdex.net/en/me/me02/125/high.webp', image_placeholder: false,
  },
  verdict: { code: 'overpriced', label: 'Overpriced', deal_pct: '-24.1', deal_pct_display: '-24.1', cutoffs: { suspicious_min: '40', good_min: '10', overpriced_max: '-10' } },
  market_price: { unit_source: { amount: '521.01', currency: 'USD' }, unit: '2177.87', total: '2177.87', quantity: 1 },
  total_cost: { total: '2700.00', asking_total: '2700.00', shipping: '0.00', extra_fees: '0.00' },
  explanation: {
    summary: 'The seller is asking well above recent TCGplayer sales for this printing. There is no shipping or fee pushing it up; the asking price alone does it.',
    written_by_ai: true,
  },
}

/** F25: the flow-reveal listing is "PSA 10 mega charizard x ex 125 phantasmal flames $1600" answered as AUD,
 *  so its result is a PSA 10 graded price in AUD (illustrative numbers, not a live price). */
export const OVERPRICED_PSA10_AUD: ChatResult = {
  ...OVERPRICED,
  currency: 'AUD',
  item: {
    ...OVERPRICED.item, product_type: 'graded', grade: '10', grading_company: 'PSA', priced_as: 'PSA 10',
    // set and rarity as TCGdex records them; the year from the set's release date (2025-11-14)
    set_id: 'me02', set_code: 'PFL', rarity: 'Special illustration rare', release_year: '2025',
  },
  verdict: { ...OVERPRICED.verdict, deal_pct: '-20.5', deal_pct_display: '-20.5' },
  market_price: { unit_source: { amount: '885.00', currency: 'USD' }, unit: '1327.50', total: '1327.50', quantity: 1 },
  total_cost: { total: '1600.00', asking_total: '1600.00', shipping: '0.00', extra_fees: '0.00' },
  price_source: {
    ...base.price_source,
    name: 'PSA 10 recent sales on eBay and Fanatics Collect (via Pokemon Price Tracker)',
    field: 'ebay.salesByGrade.psa10.smartMarketPrice.price',
    condition_basis: 'graded',
  },
  exchange_rate: { from: 'USD', to: 'AUD', rate: '1.5000', date: '2026-12-23', source: 'Frankfurter' },
  notes: [base.notes[2]],
  explanation: {
    summary: 'Recent PSA 10 sales for this card sit well under what the seller is asking, and there is no shipping or fee in the total.',
    written_by_ai: true,
  },
}

/** Decision 28: another grader gets the plain case, no label (illustrative numbers). */
export const CGC_9: ChatResult = {
  ...OVERPRICED_PSA10_AUD,
  item: { ...OVERPRICED_PSA10_AUD.item, grade: '9', grading_company: 'CGC', priced_as: 'CGC 9' },
}

export const SUSPICIOUS: ChatResult = {
  ...GOOD_DEAL,
  verdict: { code: 'suspiciously_cheap', label: 'Suspiciously cheap: check authenticity first', deal_pct: '58.9', deal_pct_display: '58.9', cutoffs: { suspicious_min: '40', good_min: '10', overpriced_max: '-10' } },
  total_cost: { total: '200.00', asking_total: '200.00', shipping: '0.00', extra_fees: '0.00' },
  explanation: {
    summary: 'Prices this far under the market are a common sign of a fake, a damaged card or a scam. Check the card carefully before paying anything.',
    written_by_ai: true,
  },
}

export const FAIR_JAPANESE_NO_IMAGE: ChatResult = {
  ...base,
  currency: 'AUD',
  item: {
    name: 'メガリザードンXex', set_name: 'インフェルノX', number: '110', language: 'ja', variant: null,
    image_url: null, image_placeholder: true,
  },
  verdict: { code: 'fair', label: 'Fair', deal_pct: '9.1', deal_pct_display: '9.1', cutoffs: { suspicious_min: '40', good_min: '10', overpriced_max: '-10' } },
  market_price: { unit_source: { amount: '376.85', currency: 'EUR' }, unit: '621.54', total: '621.54', quantity: 1 },
  total_cost: { total: '565.00', asking_total: '550.00', shipping: '15.00', extra_fees: '0.00' },
  price_source: { ...base.price_source, name: 'Cardmarket average price (via TCGdex)', field: 'pricing.cardmarket.avg' },
  exchange_rate: { from: 'EUR', to: 'AUD', rate: '1.6493', date: '2026-12-23', source: 'Frankfurter' },
  confidence: { level: 'low', reason: 'Japanese prices vary a lot between sources.', all_reasons: [] },
  explanation: {
    summary: 'Postage is included and it lands inside the fair band, but confidence is low because Japanese prices vary a lot between sources.',
    written_by_ai: true,
  },
}

const msgs = (text: string) => [{ id: 1, role: 'user' as const, kind: 'text' as const, text, payload: null }]

export const CHECK_PRICED: DealCheck = {
  id: 1, title: 'Mega Greninja ex', status: 'priced', created_at: '2026-12-23T05:00:00Z', pending: null,
  messages: [
    ...msgs('Mega Greninja ex SIR chaos rising CRI EN 116/086 mint RM385 + 15 postage nego'),
    { id: 2, role: 'assistant', kind: 'result', text: GOOD_DEAL.explanation.summary ?? '', payload: GOOD_DEAL },
  ],
}

export const CHECK_CHOOSE_CARD: DealCheck = {
  id: 2, title: 'Charizard ex', status: 'awaiting_answer', created_at: '2026-12-23T05:01:00Z',
  pending: {
    field: 'tcgdex_id', question: 'Which card is it? Tap one.', allow_text: false,
    options: [
      { value: 'sv03.5-006', label: 'Charizard ex · 151 #006 · RR', image_url: 'https://assets.tcgdex.net/en/sv/sv03.5/006/high.webp' },
      { value: 'sv03.5-183', label: 'Charizard ex · 151 #183 · IR', image_url: 'https://assets.tcgdex.net/en/sv/sv03.5/183/high.webp' },
      { value: 'sv03.5-199', label: 'Charizard ex · 151 #199 · SIR', image_url: 'https://assets.tcgdex.net/en/sv/sv03.5/199/high.webp' },
    ],
  },
  messages: [
    ...msgs('zard ex 151 NM RM130 nego'),
    { id: 2, role: 'assistant', kind: 'question', text: 'Which card is it? Tap one.', payload: null },
  ],
}

export const CHECK_CURRENCY_QUESTION: DealCheck = {
  id: 3, title: 'Mega Charizard X ex', status: 'awaiting_answer', created_at: '2026-12-23T05:02:00Z',
  pending: {
    field: 'currency', question: 'The listing says “$”. Which currency is it?', allow_text: false,
    options: [{ value: 'MYR', label: 'MYR (RM)' }, { value: 'AUD', label: 'AUD (A$)' }],
  },
  messages: [
    ...msgs('PSA 10 mega charizard x ex 125 phantasmal flames $1600'),
    { id: 2, role: 'assistant', kind: 'question', text: 'Is it English or Japanese?',
      payload: { field: 'language', question: 'Is it English or Japanese?', allow_text: false,
                 options: [{ value: 'en', label: 'English' }, { value: 'ja', label: 'Japanese' }] } },
    { id: 3, role: 'user', kind: 'text', text: 'English', payload: null },
    { id: 4, role: 'assistant', kind: 'question', text: 'The listing says “$”. Which currency is it?', payload: null },
  ],
}

export const CHECK_REJECTED: DealCheck = {
  id: 4, title: 'my whole binder', status: 'rejected', created_at: '2026-12-23T05:03:00Z', pending: null,
  messages: [
    ...msgs('my whole binder 50 cards incl 3 charizards RM2000'),
    { id: 2, role: 'assistant', kind: 'text', text: "Bundles of different cards can't be checked yet. Send one card or product from it: the listing is in the box below, ready to trim.", payload: null },
  ],
}
