// ChatView is a pure view: render each preview fixture state (fixtures are labelled sample data).
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckList } from '../../api/types'
import { CHECK_CHOOSE_CARD, CHECK_CURRENCY_QUESTION, CHECK_PRICED, CHECK_REJECTED } from '../../preview/fixtures'
import { ChatView, type ChatViewProps } from './ChatView'

const HISTORY: CheckList = {
  checks: [
    { id: 1, title: 'Mega Greninja ex', status: 'priced', verdict: 'Good deal', created_at: '2026-12-23T05:00:00Z' },
    { id: 4, title: 'my whole binder', status: 'rejected', verdict: null, created_at: '2026-12-23T05:03:00Z' },
  ],
  ai_usage_today: { calls: 2, spent_usd: '0.0002', daily_budget_usd: '0.15' },
}

function setup(over: Partial<ChatViewProps> = {}) {
  const props: ChatViewProps = {
    check: null,
    history: HISTORY,
    busy: false,
    error: null,
    onStart: vi.fn(),
    onAnswer: vi.fn(),
    onOpenCheck: vi.fn(),
    ...over,
  }
  const utils = render(<ChatView {...props} />)
  return { props, ...utils }
}

afterEach(cleanup)

describe('ChatView', () => {
  it('empty state: hero, example chips fill the box, start sends the text', async () => {
    const { props } = setup()
    expect(screen.getByRole('heading', { name: 'Check a deal' })).toBeTruthy()
    const send = screen.getByRole('button', { name: 'Check deal' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Use example: zard ex 151 NM RM130 nego' }))
    expect((screen.getByLabelText('Listing text') as HTMLTextAreaElement).value).toBe('zard ex 151 NM RM130 nego')
    await userEvent.click(send)
    expect(props.onStart).toHaveBeenCalledWith('zard ex 151 NM RM130 nego')
  })

  it('Cmd+Enter submits the listing', async () => {
    const { props } = setup()
    await userEvent.type(screen.getByLabelText('Listing text'), 'pikachu RM50{Meta>}{Enter}{/Meta}')
    expect(props.onStart).toHaveBeenCalledWith('pikachu RM50')
  })

  it('priced: listing quoted, verdict shown with text, result rendered, composer for the next listing', () => {
    setup({ check: CHECK_PRICED })
    expect(screen.getByRole('heading', { name: 'Mega Greninja ex', level: 1 })).toBeTruthy()
    expect(screen.getByText(/CRI EN 116\/086 mint RM385/)).toBeTruthy()
    expect(screen.getAllByText('Good deal').length).toBeGreaterThan(0)
    expect(within(screen.getByRole('region', { name: 'Result' })).getByText(/Shipping is already counted/)).toBeTruthy()
    expect(screen.getByLabelText('Listing text')).toBeTruthy()
  })

  it('choose card: image options are buttons with accessible names; tapping answers', async () => {
    const { props } = setup({ check: CHECK_CHOOSE_CARD })
    expect(screen.getByRole('heading', { name: 'Which card is it? Tap one.' })).toBeTruthy()
    const opts = within(screen.getByRole('group', { name: 'Which card is it? Tap one.' })).getAllByRole('button')
    expect(opts.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Charizard ex · 151 #006 · RR',
      'Charizard ex · 151 #183 · IR',
      'Charizard ex · 151 #199 · SIR',
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Charizard ex · 151 #183 · IR' }))
    expect(props.onAnswer).toHaveBeenCalledWith('sv03.5-183')
    // No listing composer while a button-only question is pending.
    expect(screen.queryByLabelText('Listing text')).toBeNull()
  })

  it('touch/pointer users: the first option is NOT auto-focused, so nothing looks pre-chosen (F3)', () => {
    window.dispatchEvent(new Event('pointerdown'))
    setup({ check: CHECK_CURRENCY_QUESTION })
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: /MYR \(RM\)/ }))
  })

  it('currency question: past answers as chips, options by keyboard (arrows + number keys)', async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' })) // a keyboard user
    const { props } = setup({ check: CHECK_CURRENCY_QUESTION })
    expect(screen.getByText('Is it English or Japanese?')).toBeTruthy()
    expect(screen.getByText('English')).toBeTruthy()
    const myr = screen.getByRole('button', { name: /MYR \(RM\)/ })
    expect(document.activeElement).toBe(myr)
    await userEvent.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /AUD \(A\$\)/ }))
    await userEvent.keyboard('2')
    expect(props.onAnswer).toHaveBeenCalledWith('AUD')
  })

  it('rejected: shows the explanation and lets you paste another listing', () => {
    setup({ check: CHECK_REJECTED })
    expect(screen.getByText(/Bundles of different cards can't be checked yet/)).toBeTruthy()
    expect(screen.getAllByText('Not checked').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Listing text')).toBeTruthy()
  })

  it('busy: shows a Checking status and disables options', () => {
    setup({ check: CHECK_CURRENCY_QUESTION, busy: true })
    expect(screen.getByRole('status').textContent).toMatch(/Checking/)
    expect((screen.getByRole('button', { name: /MYR/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('error: shown in an alert', () => {
    setup({ error: "Couldn't reach the price checker. Is it running?" })
    expect(screen.getByRole('alert').textContent).toMatch(/Couldn't reach the price checker/)
  })

  it('shows recent cards on the first screen and opens a check when tapped', async () => {
    const onOpenCheck = vi.fn()
    const history = {
      checks: [
        { id: 7, title: 'Mega Greninja ex', status: 'priced' as const, verdict: 'Good deal', created_at: '2026-12-23T05:00:00Z',
          card: { name: 'Mega Greninja ex', set_name: 'Chaos Rising', number: '116', image_url: null, verdict_code: 'good_deal' as const } },
        { id: 8, title: 'my binder', status: 'rejected' as const, verdict: null, created_at: '2026-12-23T05:00:00Z', card: null },
      ],
      ai_usage_today: { calls: 0, spent_usd: '0', daily_budget_usd: '0.15' },
    }
    setup({ history, onOpenCheck })
    const tile = screen.getByRole('button', { name: /Mega Greninja ex, Chaos Rising #116: Good deal/ })
    await userEvent.click(tile)
    expect(onOpenCheck).toHaveBeenCalledWith(7)
    // unpriced checks have no card, so they never appear in the strip (they stay in the history list)
    const strip = screen.getByRole('region', { name: 'Good deals' })
    expect(within(strip).getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByRole('region', { name: 'Recent' })).toBeNull() // nothing else to show
  })

  it('home shows only the Good deals shelf (Recent lives on History); examples hide after 3 checks (decision 27, F31)', () => {
    const card = (id: number, name: string, verdict_code: 'good_deal' | 'fair' | 'overpriced') => ({
      id, title: name, status: 'priced' as const, verdict: verdict_code, created_at: '2026-12-23T05:00:00Z',
      card: { name, set_name: 'Set', number: String(id), image_url: null, verdict_code },
    })
    const history = {
      checks: [card(1, 'Pikachu', 'overpriced'), card(2, 'Eevee', 'good_deal'), card(3, 'Mew', 'fair')],
      ai_usage_today: { calls: 0, spent_usd: '0', daily_budget_usd: '0.15' },
    }
    setup({ history, onOpenCheck: vi.fn() })
    expect(within(screen.getByRole('region', { name: 'Good deals' })).getAllByRole('button')).toHaveLength(2)
    expect(screen.queryByRole('region', { name: 'Recent' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Examples' })).toBeNull()
  })
  it('an answered question can be changed (F8)', async () => {
    const onChangeAnswer = vi.fn()
    setup({ check: CHECK_CURRENCY_QUESTION, onChangeAnswer })
    await userEvent.click(screen.getByRole('button', { name: 'Change your answer to: Is it English or Japanese?' }))
    expect(onChangeAnswer).toHaveBeenCalledWith('language')
  })

  it('a running check shows elapsed progress and can be stopped (F5, F10)', async () => {
    const onStop = vi.fn()
    const { props } = setup({ onStop })
    await userEvent.type(screen.getByLabelText('Listing text'), 'pikachu RM50')
    await userEvent.click(screen.getByRole('button', { name: 'Check deal' }))
    expect(props.onStart).toHaveBeenCalled()
    cleanup()
    // busy with a provisional listing (the container sets busy while the request runs)
    render(<ChatView {...props} busy={true} onStop={onStop} />)
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalled()
  })

  it("Hick's law: condition shows NM, LP and Not sure first; the rest behind 'More conditions'", async () => {
    const q = { field: 'condition', question: 'What condition is it in?', allow_text: false, options: [
      { value: 'NM', label: 'Near Mint' }, { value: 'LP', label: 'Lightly Played' }, { value: 'MP', label: 'Moderately Played' },
      { value: 'HP', label: 'Heavily Played' }, { value: 'DMG', label: 'Damaged' }, { value: 'unknown', label: 'Not sure' }] }
    setup({ check: { ...CHECK_CURRENCY_QUESTION, pending: q } })
    expect(screen.getByRole('button', { name: /Near Mint/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Not sure/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Damaged/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'More conditions' }))
    expect(screen.getByRole('button', { name: /Damaged/ })).toBeTruthy()
  })

  it("Hick's law: a long card list shows 6 first, then 'Show all'", async () => {
    const options = Array.from({ length: 9 }, (_, i) => ({ value: `c${i}`, label: `Card ${i} · Set #${i}`, image_url: null }))
    setup({ check: { ...CHECK_CHOOSE_CARD, pending: { ...CHECK_CHOOSE_CARD.pending!, options } } })
    expect(screen.getAllByRole('button', { name: /^Card \d/ })).toHaveLength(6)
    await userEvent.click(screen.getByRole('button', { name: 'Show all 9 cards' }))
    expect(screen.getAllByRole('button', { name: /^Card \d/ })).toHaveLength(9)
  })

  it('a rejected bundle puts its listing back in the box, ready to trim (F26)', () => {
    setup({ check: CHECK_REJECTED })
    expect((screen.getByLabelText('Listing text') as HTMLTextAreaElement).value).toBe(CHECK_REJECTED.messages[0].text)
  })

  it('going back to a fresh check keeps a typed draft instead of discarding it (F30)', async () => {
    const { rerender, props } = setup({ check: CHECK_PRICED })
    await userEvent.type(screen.getByLabelText('Listing text'), 'pikachu RM50')
    rerender(<ChatView {...props} check={null} />)
    expect((screen.getByLabelText('Listing text') as HTMLTextAreaElement).value).toBe('pikachu RM50')
  })
  it('with a result showing, the case column does not repeat the name or verdict (F10)', () => {
    const { container } = setup({ check: CHECK_PRICED })
    const head = container.querySelector('.dc-case-head')!
    expect(head.querySelector('.dc-status-verdict')).toBeNull()
    expect(head.querySelector('h1')?.className).toBe('dc-sr')
    expect(head.textContent).toContain('How it was read')
  })

})
