import { beforeEach, describe, expect, it } from 'vitest'
import { nextEntrance } from './motion'

describe('frequency of use', () => {
  beforeEach(() => window.localStorage.clear())
  it('the reveal shrinks the more results you see: full x3, short x7, then minimal', () => {
    const seq = Array.from({ length: 12 }, () => nextEntrance())
    expect(seq.slice(0, 3)).toEqual(['full', 'full', 'full'])
    expect(seq.slice(3, 10).every((e) => e === 'short')).toBe(true)
    expect(seq.slice(10)).toEqual(['minimal', 'minimal'])
  })
})
