// TEST FIXTURE responses below are hand-written for the UI test, not real prices.
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../config', () => ({ API_BASE_URL: 'http://test' }))
import { PriceCheckForm } from './PriceCheckForm'

const PRICED_FIXTURE = {
  status: 'priced',
  item: { name: 'Test Card', set_name: 'Test Set', number: '1', language: 'ja', variant: null,
          image_url: null, image_placeholder: true },
  verdict: { code: 'good_deal', label: 'Good deal', deal_pct: '18.75', deal_pct_display: '18.8', cutoffs: { suspicious_min: '40', good_min: '10', overpriced_max: '-10' } },
  currency: 'MYR',
  market_price: { unit_source: { amount: '38.28', currency: 'USD' }, unit: '160.00', total: '160.00', quantity: 1 },
  total_cost: { total: '130.00', asking_total: '130.00', shipping: '0.00', extra_fees: '0.00' },
  price_source: { name: 'Fixture source', field: 'x', updated_at: '2026-12-22T09:54:07Z', age_hours: 26,
                  fetched_at: '2026-12-23T00:00:00Z', from_saved_copy: false, condition_basis: 'general' },
  exchange_rate: { from: 'USD', to: 'MYR', rate: '4.1801', date: '2026-12-23', source: 'Frankfurter' },
  confidence: { level: 'low', reason: 'Japanese prices vary a lot between sources.', all_reasons: [] },
  notes: ['Market prices come from US and EU marketplaces.'],
}

const SEARCH_FIXTURE = {
  query_type: 'code',
  candidates: [{ tcgdex_id: 'me04-116', name: 'Mega Greninja ex', set_id: 'me04', set_name: 'Chaos Rising',
                 number: '116', image_url: null }],
  notes: [],
}

// First call answers the card search, the rest answer price checks.
function mockFetch(body: unknown, status = 200) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(JSON.stringify(SEARCH_FIXTURE), { status: 200 }))
    .mockImplementation(async () => new Response(JSON.stringify(body), { status }))
}

async function findCard() {
  await userEvent.type(screen.getByLabelText('Card name or code'), 'CRI EN 116/086')
  await userEvent.click(screen.getByRole('button', { name: 'Find' }))
  await screen.findByRole('button', { name: 'Change card' })
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('PriceCheckForm', () => {
  it('sends money as strings and shows verdict text, confidence and the image placeholder', async () => {
    const f = mockFetch(PRICED_FIXTURE)
    render(<PriceCheckForm />)
    await findCard()
    await userEvent.type(screen.getByLabelText('Asking price'), '130')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))

    expect(await screen.findByText(/Good deal/)).toBeTruthy()
    expect(screen.getByText(/Japanese prices vary/)).toBeTruthy()
    expect(screen.getByRole('img', { name: /No image yet for Test Card/ })).toBeTruthy()
    expect(f.mock.calls[0][0]).toBe('http://test/api/v1/cards/search?q=CRI+EN+116%2F086&language=en')
    const sent = JSON.parse((f.mock.calls[1][1] as RequestInit).body as string)
    expect(sent.tcgdex_id).toBe('me04-116')
    expect(sent.asking_price).toBe('130')
    expect(sent.price_basis).toBe('total')
    expect(f.mock.calls[1][0]).toBe('http://test/api/v1/price-check')
  })

  it('shows tappable choices and resends with the chosen printing', async () => {
    const f = mockFetch({ status: 'needs_choice', question: 'Which printing?',
                          options: [{ value: 'holofoil', label: 'Holofoil' }, { value: 'normal', label: 'Normal' }] })
    render(<PriceCheckForm />)
    await findCard()
    await userEvent.type(screen.getByLabelText('Asking price'), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Holofoil' }))
    const second = JSON.parse((f.mock.calls[2][1] as RequestInit).body as string)
    expect(second.variant).toBe('holofoil')
  })

  it('shows "I can\'t price this one" with the reason', async () => {
    mockFetch({ status: 'unpriceable', message: "I can't price this one.", reason: 'Too old.', item: null })
    render(<PriceCheckForm />)
    await findCard()
    await userEvent.type(screen.getByLabelText('Asking price'), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    expect(await screen.findByText("I can't price this one.")).toBeTruthy()
    expect(screen.getByText('Too old.')).toBeTruthy()
  })

  it('shows an error when the backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('network'))
    render(<PriceCheckForm />)
    await userEvent.type(screen.getByLabelText('Card name or code'), 'mega greninja ex')
    await userEvent.click(screen.getByRole('button', { name: 'Find' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn't reach the price checker/)
  })

  it('lists several matches as tappable cards for a name search', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      query_type: 'name',
      candidates: [
        { tcgdex_id: 'me04-116', name: 'Mega Greninja ex', set_id: 'me04', set_name: 'Chaos Rising', number: '116', image_url: null },
        { tcgdex_id: 'me04-122', name: 'Mega Greninja ex', set_id: 'me04', set_name: 'Chaos Rising', number: '122', image_url: null },
      ],
      notes: [],
    })))
    render(<PriceCheckForm />)
    await userEvent.type(screen.getByLabelText('Card name or code'), 'mega greninja ex')
    await userEvent.click(screen.getByRole('button', { name: 'Find' }))
    expect(await screen.findByText('Which card is it? Tap one.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Mega Greninja ex, Chaos Rising, number 122' }))
    expect(screen.getByText(/#122/)).toBeTruthy()
  })

  it('asks to pick a card before checking', async () => {
    render(<PriceCheckForm />)
    await userEvent.type(screen.getByLabelText('Asking price'), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Find and pick the card first/)
  })

  it('explains which field failed validation', async () => {
    mockFetch({ detail: [{ loc: ['body', 'tcgdex_id'], msg: "String should match pattern '^[A-Za-z0-9.\\-]+$'" }] }, 422)
    render(<PriceCheckForm />)
    await findCard()
    await userEvent.type(screen.getByLabelText('Asking price'), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/TCGdex card ID: use the ID format, e.g. me02-125/)
    expect(alert.textContent).not.toMatch(/pattern/)
  })
})

describe('Sealed search', () => {
  it('finds a product by name and checks it by its ID', async () => {
    const f = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        query_used: 'phantasmal flames Elite Trainer Box',
        candidates: [{ tcgplayer_id: '654135', name: 'Phantasmal Flames Pokemon Center Elite Trainer Box (Exclusive)',
                       set_name: 'ME02: Phantasmal Flames' }],
        notes: ['This search used 10 of your 100 free daily Pokemon Price Tracker credits.'],
      })))
      .mockResolvedValue(new Response(JSON.stringify({ status: 'unpriceable', message: "I can't price this one.",
                                                       reason: 'fixture', item: null })))
    render(<PriceCheckForm />)
    await userEvent.selectOptions(screen.getByLabelText('Product type'), 'sealed')
    await userEvent.type(screen.getByLabelText('Sealed product name'), 'phantasmal flames ETB')
    await userEvent.click(screen.getByRole('button', { name: 'Find' }))
    expect(await screen.findByText(/used 10 of your 100/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /Pokemon Center Elite Trainer Box/ }))
    await userEvent.type(screen.getByLabelText('Asking price'), '900')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await screen.findByText("I can't price this one.")
    const sent = JSON.parse((f.mock.calls[1][1] as RequestInit).body as string)
    expect(sent.tcgplayer_id).toBe('654135')
    expect(sent.product_type).toBe('sealed')
  })
})
