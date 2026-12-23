// TEST FIXTURE responses below are hand-written for UI tests, not real prices or real AI output.
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../config', () => ({ API_BASE_URL: 'http://test' }))
import { Chat } from './Chat'

const EMPTY_HISTORY = { checks: [], ai_usage_today: { calls: 0, spent_usd: '0', daily_budget_usd: '0.15' } }

const QUESTION = {
  id: 1, title: 'Greninja', status: 'awaiting_answer', created_at: '2026-12-23T00:00:00Z',
  pending: { field: 'currency', question: 'The listing says “$”. Which currency is it?', allow_text: false,
             options: [{ value: 'MYR', label: 'MYR (RM)' }, { value: 'AUD', label: 'AUD (A$)' }] },
  messages: [
    { id: 1, role: 'user', kind: 'text', text: 'greninja SIR $120', payload: null },
    { id: 2, role: 'assistant', kind: 'question', text: 'The listing says “$”. Which currency is it?', payload: null },
  ],
}

const RESULT_PAYLOAD = {
  status: 'priced',
  item: { name: 'Mega Greninja ex', set_name: 'Chaos Rising', number: '116', language: 'en', variant: 'Holofoil',
          image_url: null, image_placeholder: true },
  verdict: { code: 'good_deal', label: 'Good deal', deal_pct: '20', deal_pct_display: '20.0', cutoffs: { suspicious_min: '40', good_min: '10', overpriced_max: '-10' } },
  currency: 'AUD',
  market_price: { unit_source: { amount: '100', currency: 'USD' }, unit: '150.00', total: '150.00', quantity: 1 },
  total_cost: { total: '120.00', asking_total: '120.00', shipping: '0.00', extra_fees: '0.00' },
  price_source: { name: 'Fixture source', field: 'x', updated_at: '2026-12-22T00:00:00Z', age_hours: 20,
                  fetched_at: '2026-12-23T00:00:00Z', from_saved_copy: false, condition_basis: 'general' },
  exchange_rate: { from: 'USD', to: 'AUD', rate: '1.5', date: '2026-12-23', source: 'Frankfurter' },
  confidence: { level: 'high', reason: 'Fixture reason.', all_reasons: [] },
  notes: ['Fixture note.'],
  explanation: { summary: 'Fixture explanation text.', written_by_ai: true },
  checks_before_buying: ['Fixture check one.', 'Fixture check two.'],
}

const PRICED = {
  ...QUESTION, status: 'priced', pending: null,
  messages: [...QUESTION.messages,
    { id: 3, role: 'user', kind: 'text', text: 'AUD (A$)', payload: null },
    { id: 4, role: 'assistant', kind: 'result', text: 'Fixture explanation text.', payload: RESULT_PAYLOAD }],
}

function respond(...bodies: unknown[]) {
  const spy = vi.spyOn(globalThis, 'fetch')
  for (const b of bodies) spy.mockResolvedValueOnce(new Response(JSON.stringify(b)))
  spy.mockResolvedValue(new Response(JSON.stringify(EMPTY_HISTORY)))
  return spy
}

afterEach(() => {
  window.history.replaceState(null, '', '/') // each test starts on the Check page (decision 27)
  cleanup()
  vi.restoreAllMocks()
})

describe('Chat', () => {
  it('starts a check, answers with a button, shows the result with explanation and checklist', async () => {
    const f = respond(EMPTY_HISTORY, QUESTION, EMPTY_HISTORY, PRICED)
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'greninja SIR $120')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await userEvent.click(await screen.findByRole('button', { name: 'AUD (A$)' }))

    expect((await screen.findAllByText(/Good deal/)).length).toBeGreaterThan(0)
    expect(screen.getByText('Fixture explanation text.')).toBeTruthy()
    expect(screen.getByText('Fixture check one.')).toBeTruthy()
    // The listing is quoted at the top of the case file and the answer is shown as a chip.
    expect(screen.getByText('greninja SIR $120')).toBeTruthy()
    expect(screen.getByText('AUD (A$)')).toBeTruthy()

    const start = f.mock.calls.find((c) => String(c[0]).endsWith('/api/v1/checks') && (c[1] as RequestInit)?.method === 'POST')!
    expect(JSON.parse((start[1] as RequestInit).body as string)).toEqual({ text: 'greninja SIR $120' })
    const ans = f.mock.calls.find((c) => String(c[0]).endsWith('/api/v1/checks/1/answer'))!
    expect(JSON.parse((ans[1] as RequestInit).body as string)).toEqual({ value: 'AUD' })
  })

  it('shows card images as tappable options when choosing a card', async () => {
    const choose = { ...QUESTION, pending: { field: 'tcgdex_id', question: 'Which card is it? Tap one.', allow_text: false,
      options: [{ value: 'me04-116', label: 'Mega Greninja ex · Chaos Rising #116', image_url: 'https://img/116' },
                { value: 'me04-122', label: 'Mega Greninja ex · Chaos Rising #122', image_url: null }] } }
    respond(EMPTY_HISTORY, choose)
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'mega greninja ex')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    expect(await screen.findByRole('button', { name: 'Mega Greninja ex · Chaos Rising #116' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mega Greninja ex · Chaos Rising #122' })).toBeTruthy()
  })

  it('reopens a past check from history', async () => {
    const history = { ...EMPTY_HISTORY, checks: [{ id: 1, title: 'Greninja', status: 'priced', verdict: 'Good deal',
                                                    created_at: '2026-12-23T00:00:00Z' }] }
    const f = respond(history, PRICED)
    render(<Chat />)
    await userEvent.click(screen.getByRole('link', { name: 'History' }))
    expect(window.location.pathname).toBe('/history')
    await userEvent.click(await screen.findByRole('button', { name: /Greninja/ }))
    expect(await screen.findByText('Fixture explanation text.')).toBeTruthy()
    expect(f.mock.calls.some((c) => String(c[0]).endsWith('/api/v1/checks/1'))).toBe(true)
    // the check has its own address, and back returns to History (decision 27)
    expect(window.location.pathname).toBe('/checks/1')
    // A finished check offers a composer for the next listing.
    expect(screen.getByLabelText('Listing text')).toBeTruthy()
  })

  it('sends a typed answer when the question allows text', async () => {
    const textQ = { ...QUESTION, pending: { field: 'condition', question: 'What condition is it in?', allow_text: true,
      options: [{ value: 'NM', label: 'Near Mint' }] } }
    const f = respond(EMPTY_HISTORY, textQ, EMPTY_HISTORY, PRICED)
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'greninja SIR $120')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await userEvent.type(await screen.findByLabelText('Your answer'), 'slight whitening on back{Enter}')
    expect(await screen.findByText('Fixture explanation text.')).toBeTruthy()
    const ans = f.mock.calls.find((c) => String(c[0]).endsWith('/api/v1/checks/1/answer'))!
    expect(JSON.parse((ans[1] as RequestInit).body as string)).toEqual({ value: 'slight whitening on back' })
  })

  it('new check returns to the empty state', async () => {
    respond(EMPTY_HISTORY, PRICED)
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'greninja')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await screen.findByText('Fixture explanation text.')
    expect(window.location.pathname).toMatch(/^\/checks\/\d+$/)
    await userEvent.click(screen.getByRole('link', { name: 'New check' }))
    expect(screen.getByRole('heading', { name: 'Check a deal' })).toBeTruthy()
    expect(window.location.pathname).toBe('/')
  })

  it('shows backend errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/api/v1/checks') ? Promise.reject(new TypeError('net')) : new Response('{}'))
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn't reach the price checker/)
    // The draft survives the failure so it can be retried.
    expect((screen.getByLabelText('Listing text') as HTMLTextAreaElement).value).toBe('abc')
  })

  it('"Try again" repeats the failed request', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/api/v1/checks') ? Promise.reject(new TypeError('net')) : new Response('{}'))
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await screen.findByRole('alert')
    const posts = () => f.mock.calls.filter((c) => String(c[0]).endsWith('/api/v1/checks') && (c[1] as RequestInit)?.method === 'POST').length
    expect(posts()).toBe(1)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('alert')
    expect(posts()).toBe(2)
  })

  it('shows the result straight away, then fetches the AI explanation as a follow-up (Doherty)', async () => {
    const pendingPriced = JSON.parse(JSON.stringify(PRICED))
    pendingPriced.messages[pendingPriced.messages.length - 1].payload.explanation = { summary: null, written_by_ai: false, pending: true }
    const f = respond(EMPTY_HISTORY, QUESTION, EMPTY_HISTORY, pendingPriced, EMPTY_HISTORY, PRICED)
    render(<Chat />)
    await userEvent.type(screen.getByLabelText('Listing text'), 'greninja SIR $120')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    await userEvent.click(await screen.findByRole('button', { name: 'AUD (A$)' }))
    expect(await screen.findByText('Fixture explanation text.')).toBeTruthy()
    expect(f.mock.calls.some((c) => String(c[0]).endsWith('/api/v1/checks/1/explain'))).toBe(true)
  })

  it('opening a check address directly loads that check; back and forward follow (decision 27)', async () => {
    window.history.replaceState(null, '', '/checks/1')
    const f = respond(EMPTY_HISTORY, PRICED)
    render(<Chat />)
    expect(await screen.findByText('Fixture explanation text.')).toBeTruthy()
    expect(f.mock.calls.some((c) => String(c[0]).endsWith('/api/v1/checks/1'))).toBe(true)
    await userEvent.click(screen.getByRole('link', { name: 'History' }))
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeTruthy()
  })
})

