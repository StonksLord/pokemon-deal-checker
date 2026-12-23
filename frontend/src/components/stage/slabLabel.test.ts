import { describe, expect, it } from 'vitest'
import { PSA_GRADE_WORDS, slabLabel } from './slabLabel'

describe('slabLabel (decision 28)', () => {
  it('matches the owner\'s close-up: "2026 POKEMON ASC EN / MEGA DRAGONITE ex / MEGA ATTACK RARE"', () => {
    expect(
      slabLabel({ name: 'Mega Dragonite ex', set_name: 'Ascended Heroes', set_code: 'ASC', number: '271',
        language: 'en', rarity: 'Mega Attack Rare', release_year: '2026', grade: '10' }),
    ).toEqual({
      left: ['2026 POKEMON ASC EN', 'MEGA DRAGONITE ex', 'MEGA ATTACK RARE'],
      right: ['#271', 'GEM MT', '10'],
    })
  })

  it('the owner\'s test card: set code from the card, ex kept lowercase', () => {
    const l = slabLabel({ name: 'Mega Charizard X ex', set_name: 'Phantasmal Flames', set_code: 'PFL', number: '125',
      language: 'en', rarity: 'Special illustration rare', release_year: '2025', grade: '10' })
    expect(l.left).toEqual(['2025 POKEMON PFL EN', 'MEGA CHARIZARD X ex', 'SPECIAL ILLUSTRATION RARE'])
  })

  it('older sets (before code labels) print the set name', () => {
    const l = slabLabel({ name: 'Charizard', set_name: 'Legendary Treasures', set_code: 'LTR', number: '19',
      language: 'en', release_year: '2013', grade: '9' })
    expect(l.left[0]).toBe('2013 POKEMON LEGENDARY TREASURES')
    expect(l.right).toEqual(['#19', 'MINT', '9'])
  })

  it('Japanese cards use "P.M. JPN." and the printed set code', () => {
    const l = slabLabel({ name: 'メガリザードンXex', set_name: 'インフェルノX', set_id: 'M2', number: '110',
      language: 'ja', release_year: '2025', grade: '9' })
    expect(l.left[0]).toBe('2025 P.M. JPN. M2')
    expect(l.right).toEqual(['#110', 'MINT', '9'])
  })

  it('never guesses: unconfirmed grade words and missing data are left blank', () => {
    const l = slabLabel({ name: 'Pikachu', set_name: 'Base', number: null, language: 'en', grade: '8.5' })
    expect(l.left).toEqual(['POKEMON BASE', 'PIKACHU', ''])
    expect(l.right).toEqual(['', '', '8.5'])
  })

  it('has a word for every whole grade', () => {
    for (let g = 1; g <= 10; g++) expect(PSA_GRADE_WORDS[String(g)]).toBeTruthy()
  })
})
