import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PREVIEW_STATES, PreviewPage } from './PreviewPage'

function at(url: string) {
  window.history.pushState({}, '', url)
}

describe('PreviewPage', () => {
  afterEach(() => {
    cleanup()
    at('/')
  })

  it('renders the index with every state, marked as sample data', () => {
    at('/preview')
    const { container } = render(<PreviewPage />)
    expect(screen.getByText('Design preview: sample data, not live prices')).toBeTruthy()
    for (const s of PREVIEW_STATES) expect(container.querySelector(`#${s.name}`)).not.toBeNull()
  })

  it('renders a single state without gallery chrome', () => {
    at('/preview?state=result-good')
    const { container } = render(<PreviewPage />)
    expect(container.querySelector('[data-preview-state="result-good"]')).not.toBeNull()
    expect(screen.queryByText('Design preview: sample data, not live prices')).toBeNull()
  })

  it('shows a message for an unknown state', () => {
    at('/preview?state=nope')
    render(<PreviewPage />)
    expect(screen.getByRole('alert').textContent).toContain('nope')
  })
})
