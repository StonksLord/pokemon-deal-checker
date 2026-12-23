import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { AppShell } from './AppShell'

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('AppShell navigation (decision 27)', () => {
  it('has only the tabs that work today, marks the current page, and links navigate in-app', async () => {
    render(<AppShell active="check"><p>page</p></AppShell>)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const links = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)
    expect(links).toEqual(['New check', 'History'])
    expect(screen.getByRole('link', { name: 'New check' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'History' }).getAttribute('aria-current')).toBeNull()
    await userEvent.click(screen.getByRole('link', { name: 'History' }))
    expect(window.location.pathname).toBe('/history')
  })

  it('first Tab offers "Skip to content" (F18)', async () => {
    render(<AppShell active="check"><p>page</p></AppShell>)
    await userEvent.tab()
    expect(document.activeElement?.textContent).toBe('Skip to content')
  })
})
