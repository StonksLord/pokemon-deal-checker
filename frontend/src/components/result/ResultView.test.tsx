// Uses the clearly labelled PREVIEW FIXTURES (illustrative numbers, not live prices).
import userEvent from '@testing-library/user-event'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ChatResult } from '../../api/types'
import { CGC_9, FAIR_JAPANESE_NO_IMAGE, GOOD_DEAL, OVERPRICED, OVERPRICED_PSA10_AUD, SUSPICIOUS } from '../../preview/fixtures'
import { ResultView } from './ResultView'
import { dealPhrase, gaugePosition, groupDigits, readDealPct } from './format'

afterEach(cleanup)

const verdictSection = () => screen.getByRole('region', { name: 'Verdict' })

describe('ResultView', () => {
  it.each([
    [GOOD_DEAL, 'good_deal', 'Good deal'],
    [FAIR_JAPANESE_NO_IMAGE, 'fair', 'Fair'],
    [OVERPRICED, 'overpriced', 'Overpriced'],
    [SUSPICIOUS, 'suspiciously_cheap', 'Suspiciously cheap: check authenticity first'],
  ] as [ChatResult, string, string][])('shows the %#th verdict as text plus an icon', (fixture, code, label) => {
    const { container } = render(<ResultView result={fixture} />)
    const v = verdictSection()
    // long labels are split into a short head and an instruction line (F29); all words must be there
    const [head, ...tail] = label.split(': ')
    expect(within(v).getByText(head)).toBeTruthy()
    if (tail.length) expect(v.textContent?.toLowerCase()).toContain(tail.join(': ').toLowerCase())
    expect(v.querySelector(`svg[data-icon="${code}"]`)).not.toBeNull()
    expect(container.querySelector(`.rv--${code}`)).not.toBeNull()
  })

  it('words the deal % from deal_pct_display: below market', () => {
    render(<ResultView result={GOOD_DEAL} />)
    const v = verdictSection()
    expect(v.textContent).toContain('17.9%')
    expect(v.textContent).toContain('below market')
  })

  it('words the deal % from deal_pct_display: a leading "-" means above market', () => {
    render(<ResultView result={OVERPRICED} />)
    const v = verdictSection()
    expect(v.textContent).toContain('24.1%')
    expect(v.textContent).toContain('above market')
    expect(v.textContent).not.toContain('-24.1')
  })

  it('gives the gauge an accessible text equivalent with the backend numbers', () => {
    render(<ResultView result={GOOD_DEAL} />)
    const gauge = screen.getByRole('img', { name: /Price gauge/ })
    const name = gauge.getAttribute('aria-label')!
    expect(name).toContain('MYR 400.00')
    expect(name).toContain('17.9% below market')
    expect(name).toContain('MYR 487.15')
    expect(name).toContain('Good deal')
  })

  it('shows market price and total cost as big figures', () => {
    const { container } = render(<ResultView result={OVERPRICED} />)
    const prices = screen.getByRole('region', { name: 'Price comparison' })
    expect(prices.textContent).toContain('2,177.87')
    expect(prices.textContent).toContain('2,700.00')
    // the required US/EU note appears exactly once, in the source line (F8)
    expect(container.textContent).toMatch(/TCGplayer market price \(US marketplace\)/)
    expect(container.textContent?.match(/Local prices in Malaysia and Australia can differ/g)).toHaveLength(1)
  })

  it('puts source, exchange rate, breakdown and notes in a collapsed Details section', () => {
    const { container } = render(<ResultView result={GOOD_DEAL} />)
    const details = container.querySelector('details')!
    expect(details.open).toBe(false)
    const t = details.textContent!
    // one source name everywhere; the data provider gets its own row (F16)
    expect(t).toContain('TCGplayer market price')
    expect(t).not.toContain('(via TCGdex)')
    expect(t).toContain('Data from')
    expect(t).toContain('Any condition (no condition-specific price exists)')
    expect(t).toContain('USD 116.54')
    expect(t).toContain('1 USD = 4.1801 MYR · Frankfurter · 2026-12-23')
    expect(t).toContain('26 hours ago')
    expect(t).toContain('MYR 385.00')
    expect(t).toContain('MYR 15.00')
    // the US/EU note lives once under the figures now, not again in Details (F8)
    expect(t).not.toContain('Market prices come from US and EU marketplaces')
    expect(t).not.toContain('saved copy')
  })

  it('warns when the price is from a saved copy and shows quantity above 1', () => {
    const r: ChatResult = {
      ...GOOD_DEAL,
      price_source: { ...GOOD_DEAL.price_source, from_saved_copy: true },
      market_price: { ...GOOD_DEAL.market_price, quantity: 2, unit: '243.58' },
    }
    const { container } = render(<ResultView result={r} />)
    const t = container.querySelector('details')!.textContent!
    expect(t).toContain('saved copy')
    expect(t).toContain('Quantity2')
    expect(screen.getByText('Market price × 2')).toBeTruthy()
  })

  it('renders the summary, confidence, checklist and disclaimer', () => {
    render(<ResultView result={GOOD_DEAL} />)
    expect(screen.getByText(GOOD_DEAL.explanation.summary!)).toBeTruthy()
    expect(screen.getByText(/Price data: high confidence/)).toBeTruthy()
    expect(screen.getByText(GOOD_DEAL.confidence.reason)).toBeTruthy()
    const checks = screen.getByRole('region', { name: 'Before you buy' })
    expect(within(checks).getAllByRole('listitem')).toHaveLength(GOOD_DEAL.checks_before_buying.length)
    expect(screen.getByText(/can't confirm a card is genuine/)).toBeTruthy()
  })

  it('works without an image (Japanese placeholder) and shows card identity', () => {
    render(<ResultView result={FAIR_JAPANESE_NO_IMAGE} />)
    expect(screen.getByRole('heading', { level: 2, name: 'メガリザードンXex' })).toBeTruthy()
    expect(screen.getByRole('img', { name: /image not available yet/ })).toBeTruthy()
    const meta = screen.getByRole('list', { name: 'Card details' })
    expect(meta.textContent).toContain('#110')
    expect(meta.textContent).toContain('Japanese')
    expect(screen.getByText(/Price data: low confidence/)).toBeTruthy()
    expect(verdictSection().textContent).toContain('9.1%')
  })

  it('does not add collection or wishlist buttons yet (Stage 5)', () => {
    render(<ResultView result={GOOD_DEAL} />)
    expect(screen.queryByRole('button', { name: /collection|wishlist/i })).toBeNull()
  })
})

describe('format helpers', () => {
  it('reads deal % text without changing the digits', () => {
    expect(readDealPct('-24.1')).toEqual({ digits: '24.1', direction: 'above' })
    expect(readDealPct('17.9')).toEqual({ digits: '17.9', direction: 'below' })
    expect(readDealPct('0.0').direction).toBe('at')
    expect(dealPhrase('58.9')).toBe('58.9% below market')
  })

  it('groups digits on the string, not a float', () => {
    expect(groupDigits('2177.87')).toBe('2,177.87')
    expect(groupDigits('1234567.10')).toBe('1,234,567.10')
    expect(groupDigits('15.00')).toBe('15.00')
  })

  it('clamps the gauge position: cheaper sits left, dearer sits right', () => {
    expect(gaugePosition('0')).toBe(50)
    expect(gaugePosition('60')).toBe(0)
    expect(gaugePosition('95')).toBe(0)
    expect(gaugePosition('-200')).toBe(100)
    expect(gaugePosition('17.9')).toBeLessThan(50)
  })

  it('checklist items are real checkboxes and stay ticked when the result is reopened (F6)', async () => {
    window.localStorage.clear()
    const first = render(<ResultView result={GOOD_DEAL} />)
    const box = screen.getByRole('checkbox', { name: GOOD_DEAL.checks_before_buying[0] })
    await userEvent.click(box)
    expect((box as HTMLInputElement).checked).toBe(true)
    first.unmount()
    render(<ResultView result={GOOD_DEAL} />)
    expect((screen.getByRole('checkbox', { name: GOOD_DEAL.checks_before_buying[0] }) as HTMLInputElement).checked).toBe(true)
  })

  it('gauge bands show ranges taken from the backend cutoffs (F21)', () => {
    const { container } = render(<ResultView result={GOOD_DEAL} />)
    const labels = container.querySelector('.rv-gauge__labels')!.textContent
    expect(labels).toContain('10–40% off')
    expect(labels).toContain('±10%')
    expect(labels).toContain('40%+ off')
  })

  it('shows a quiet placeholder while the AI explanation is on its way (numbers already final)', () => {
    const pending = { ...GOOD_DEAL, explanation: { summary: null, written_by_ai: false, pending: true } }
    render(<ResultView result={pending} />)
    expect(screen.getByRole('status').textContent).toMatch(/Writing a short explanation/)
    expect(screen.getByText(/17.9%/)).toBeTruthy() // the verdict and numbers don't wait
  })

  it('the reveal waits for the card: marked ready once the card shows (F1)', async () => {
    const { container } = render(<ResultView result={GOOD_DEAL} />)
    // jsdom has no WebGL, so the flat card shows at once and the result is released straight away
    await new Promise((r) => setTimeout(r, 0))
    expect(container.querySelector('.rv')?.hasAttribute('data-card-ready')).toBe(true)
  })

  it('says what was priced: the grade on graded results, the condition on raw ones (F2)', () => {
    const graded = { ...GOOD_DEAL, item: { ...GOOD_DEAL.item, product_type: 'graded' as const, priced_as: 'PSA 10' } }
    const { container, unmount } = render(<ResultView result={graded} />)
    expect(container.querySelector('.rv-id__meta')?.textContent).toContain('PSA 10')
    expect(container.textContent).toContain('Market price (PSA 10)')
    unmount()
    const raw = { ...GOOD_DEAL, item: { ...GOOD_DEAL.item, product_type: 'raw' as const, priced_as: 'Near Mint' } }
    const r = render(<ResultView result={raw} />)
    expect(r.container.querySelector('.rv-id__meta')?.textContent).toContain('Near Mint')
    expect(r.container.textContent).not.toContain('Market price (Near Mint)') // raw prices aren't condition-specific
  })

  it('shows how the total cost was made when there is postage (F15)', () => {
    render(<ResultView result={GOOD_DEAL} />) // fixture: 385.00 + 15.00 postage = 400.00
    expect(screen.getByRole('region', { name: 'Price comparison' }).textContent).toContain('385.00 + 15.00 postage')
  })

  it('graded results sit in a slab: PSA with its label, other graders the plain case, raw none (decision 28)', () => {
    const psa = render(<ResultView result={OVERPRICED_PSA10_AUD} />)
    const stage = psa.container.querySelector('.cs')!
    expect(stage.getAttribute('data-slab')).toBe('PSA')
    expect(stage.getAttribute('aria-label')).toMatch(/in a PSA slab, GEM MT 10/)
    // no WebGL in tests, so this is the CSS slab; its label is drawn on a canvas (text in slabLabel tests)
    expect(psa.container.querySelector('canvas.cs-slab-label')).toBeTruthy()
    psa.unmount()
    const cgc = render(<ResultView result={CGC_9} />)
    expect(cgc.container.querySelector('.cs')?.getAttribute('data-slab')).toBe('CGC')
    expect(cgc.container.querySelector('.cs-slab-label')).toBeNull()
    cgc.unmount()
    const raw = render(<ResultView result={GOOD_DEAL} />)
    expect(raw.container.querySelector('.cs')?.hasAttribute('data-slab')).toBe(false)
  })

  it('the slab build never wears down with use: fresh results build in full, reopened ones show it built', () => {
    for (const entrance of ['full', 'short', 'minimal']) {
      const r = render(<ResultView result={OVERPRICED_PSA10_AUD} entrance={entrance} />)
      expect(r.container.querySelector('.cs-slab')?.getAttribute('data-play')).toBe('full')
      r.unmount()
    }
    const reopened = render(<ResultView result={OVERPRICED_PSA10_AUD} entrance="none" />)
    expect(reopened.container.querySelector('.cs-slab')?.getAttribute('data-play')).toBe('none')
  })
})
