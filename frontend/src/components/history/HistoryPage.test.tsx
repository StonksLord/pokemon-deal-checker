// TEST FIXTURE history below is hand-written for UI tests, not real checks or prices.
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HistoryPage } from './HistoryPage'

const today = new Date().toISOString()
const HISTORY = {
  checks: [
    { id: 7, title: 'Mega Greninja ex', status: 'priced' as const, verdict: 'Good deal', created_at: today,
      card: { name: 'Mega Greninja ex', set_name: 'Chaos Rising', number: '116', image_url: 'x.webp',
              verdict_code: 'good_deal' as const, total_cost: '400.00', currency: 'MYR' } },
    { id: 8, title: 'my binder', status: 'rejected' as const, verdict: null, created_at: today, card: null },
  ],
  ai_usage_today: { calls: 2, spent_usd: '0.0002', daily_budget_usd: '0.15', percent_used: 0 },
}

afterEach(cleanup)

describe('HistoryPage (decision 27)', () => {
  it('shows the Recent shelf, checks grouped by day with set/# and price, and the AI budget', () => {
    render(<HistoryPage history={HISTORY} busy={false} error={null} onOpenCheck={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Recent' })).getAllByRole('button')).toHaveLength(1)
    const day = screen.getByRole('region', { name: 'Today' })
    expect(day.textContent).toContain('Chaos Rising #116')
    expect(day.textContent).toContain('MYR 400.00')
    expect(day.textContent).toContain('my binder')
    expect(screen.getByText('Under 1% used')).toBeTruthy()
  })

  it('opens a check from the list', async () => {
    const onOpenCheck = vi.fn()
    render(<HistoryPage history={HISTORY} busy={false} error={null} onOpenCheck={onOpenCheck} />)
    await userEvent.click(within(screen.getByRole('region', { name: 'Today' })).getByRole('button', { name: /my binder/ }))
    expect(onOpenCheck).toHaveBeenCalledWith(8)
  })

  it('says so when there are no checks yet', () => {
    render(<HistoryPage history={{ ...HISTORY, checks: [] }} busy={false} error={null} onOpenCheck={vi.fn()} />)
    expect(screen.getByText('No checks yet.')).toBeTruthy()
  })

  it('graded checks show as small slabs with their grade (decision 28)', () => {
    const graded = { ...HISTORY, checks: [{ ...HISTORY.checks[0], card: { ...HISTORY.checks[0].card!, grading_company: 'PSA', grade: '10' } }] }
    const { container } = render(<HistoryPage history={graded} busy={false} error={null} onOpenCheck={vi.fn()} />)
    const slabs = container.querySelectorAll('.dc-slab[data-company="PSA"]')
    expect(slabs.length).toBe(2) // the Recent shelf and the list row
    expect(slabs[0].querySelector('.dc-slab-grade')?.textContent).toBe('10')
  })
})
