import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { navigate, parseRoute, usePath } from './route'

describe('routes (decision 27)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('parses the three pages', () => {
    expect(parseRoute('/')).toEqual({ name: 'check' })
    expect(parseRoute('/history/')).toEqual({ name: 'history' })
    expect(parseRoute('/checks/12')).toEqual({ name: 'checkId', id: 12 })
    expect(parseRoute('/checks/abc')).toEqual({ name: 'other', path: '/checks/abc' })
  })

  it('navigate pushes an entry and re-renders; back returns', async () => {
    const { result } = renderHook(() => usePath())
    act(() => navigate('/history'))
    expect(result.current).toBe('/history')
    const before = window.history.length
    act(() => navigate('/checks/3'))
    expect(window.history.length).toBe(before + 1)
    await act(async () => {
      window.history.back()
      await new Promise((r) => window.addEventListener('popstate', r, { once: true }))
    })
    expect(result.current).toBe('/history')
  })
})
