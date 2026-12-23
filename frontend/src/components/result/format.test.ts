import { describe, expect, it } from 'vitest'
import { gaugeZones } from './format'

describe('gaugeZones', () => {
  it('draws bands from the cutoffs the backend sends, not hardcoded copies', () => {
    const z = gaugeZones({ suspicious_min: '35', good_min: '8', overpriced_max: '-12' })
    expect(z.map((b) => [b.code, b.from, b.to])).toEqual([
      ['suspiciously_cheap', 60, 35],
      ['good_deal', 35, 8],
      ['fair', 8, -12],
      ['overpriced', -12, -60],
    ])
  })
})
