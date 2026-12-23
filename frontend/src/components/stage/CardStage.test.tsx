// jsdom has no WebGL, so these exercise the CSS-3D fallback and the placeholder face.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CardStage } from './CardStage'

const IMG = 'https://assets.tcgdex.net/en/me/me04/116/high.webp' // fixture URL, not fetched in jsdom

function mockMatchMedia(matches: (q: string) => boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches(query), media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }))
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('CardStage', () => {
  it('is one labelled image for assistive tech', () => {
    render(<CardStage imageUrl={IMG} name="Mega Greninja ex" setName="Chaos Rising" number="116" verdict="good_deal" />)
    const stage = screen.getByRole('img', { name: 'Mega Greninja ex, Chaos Rising #116' })
    expect(stage.getAttribute('data-verdict')).toBe('good_deal')
    // Decorative internals are hidden; the art itself has empty alt.
    expect(stage.querySelector('img')?.getAttribute('alt')).toBe('')
    expect(stage.querySelector('img')?.getAttribute('crossorigin')).toBe('anonymous')
  })

  it('falls back to the CSS card when WebGL is unavailable', () => {
    render(<CardStage imageUrl={IMG} name="Mega Greninja ex" size="lg" />)
    expect(screen.getByRole('img').getAttribute('data-mode')).toBe('css')
    expect(document.querySelector('canvas')).toBeNull()
  })

  it('never uses WebGL for small grid cards', () => {
    render(<CardStage imageUrl={IMG} name="Charizard ex" size="sm" />)
    const stage = screen.getByRole('img', { name: 'Charizard ex' })
    expect(stage.getAttribute('data-mode')).toBe('css')
    expect(stage.className).toContain('cs--sm')
  })

  it('shows an intentional placeholder when there is no image', () => {
    render(<CardStage imageUrl={null} name="Mega Gengar ex" setName="Abyss Eye" number="201" />)
    expect(screen.getByRole('img', { name: 'Mega Gengar ex, Abyss Eye #201 (image not available yet)' })).toBeTruthy()
    expect(screen.getByText('Image not available yet')).toBeTruthy()
    expect(screen.getByText('Mega Gengar ex')).toBeTruthy()
    expect(screen.getByText('Abyss Eye · #201')).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
  })

  it('switches to the placeholder if the image fails to load', () => {
    render(<CardStage imageUrl={IMG} name="Mega Greninja ex" number="116" />)
    fireEvent.error(document.querySelector('img')!)
    expect(screen.getByText('Image not available yet')).toBeTruthy()
  })

  it('labels a card without set or number by name only', () => {
    render(<CardStage imageUrl={IMG} name="Pikachu" />)
    expect(screen.getByRole('img', { name: 'Pikachu' })).toBeTruthy()
  })

  it('respects prefers-reduced-motion', () => {
    mockMatchMedia((q) => q.includes('prefers-reduced-motion'))
    render(<CardStage imageUrl={IMG} name="Mega Greninja ex" />)
    expect(screen.getByRole('img').getAttribute('data-motion')).toBe('reduced')
  })

  it('animates by default', () => {
    mockMatchMedia(() => false)
    render(<CardStage imageUrl={IMG} name="Mega Greninja ex" />)
    expect(screen.getByRole('img').getAttribute('data-motion')).toBe('full')
  })
})
