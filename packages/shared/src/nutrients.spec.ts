import { describe, expect, it } from 'vite-plus/test'
import { NUTRIENTS, nutrientRecord } from './nutrients'

const PUBLISHED_KEYS = ['protein', 'carbohydrate', 'fat', 'fiber', 'sugar', 'sodium']

describe('NUTRIENTS', () => {
  it('keeps every published key, since each one is an API field and a database column', () => {
    expect(
      NUTRIENTS.map(({ key }) => key),
      'Renaming or removing a nutrient changes the API and needs a migration that renames or drops its columns in food_entries and daily_goals.',
    ).toEqual(expect.arrayContaining(PUBLISHED_KEYS))
  })
})

describe('nutrientRecord', () => {
  it('gives one value per nutrient, keyed by the nutrient', () => {
    expect(nutrientRecord(({ unit }) => unit)).toEqual({
      protein: 'g',
      carbohydrate: 'g',
      fat: 'g',
      fiber: 'g',
      sugar: 'g',
      sodium: 'mg',
    })
  })
})
