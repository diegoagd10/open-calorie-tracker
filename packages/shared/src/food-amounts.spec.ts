import { describe, expect, it } from 'vite-plus/test'
import { entryTotalsOf, perServingValuesOf, toPerServingValue, totalOf } from './food-amounts'
import { foodEntrySchema } from './food'

describe('totalOf', () => {
  it.each([
    [12.02, 3, 36.06],
    [33.33, 3, 99.99],
    [0.01, 20, 0.2],
    [180, 2, 360],
    [150, 0.01, 1.5],
    [150, 0.5, 75],
    [12, 0.5, 6],
    [150, 1.5, 225],
    [150, 2.62, 393],
    [12, 2.62, 31.44],
    [9_999, 20, 199_980],
    [0, 5, 0],
  ])(
    'makes a per-serving value of %d with a quantity of %d an entry total of %d',
    (perServing, quantity, total) => {
      expect(totalOf(perServing, quantity)).toBe(total)
    },
  )

  it('carries a missing nutrient through as missing', () => {
    expect(totalOf(null, 3)).toBeNull()
  })
})

describe('entryTotalsOf', () => {
  it('multiplies every per-serving value by the quantity, and carries missing nutrients through', () => {
    expect(
      entryTotalsOf(
        {
          calories: 33.33,
          protein: 12.01,
          carbohydrate: null,
          fat: 0.01,
          fiber: null,
          sugar: 9_999,
          sodium: 0,
        },
        3,
      ),
    ).toEqual({
      calories: 99.99,
      protein: 36.03,
      carbohydrate: null,
      fat: 0.03,
      fiber: null,
      sugar: 29_997,
      sodium: 0,
    })
  })

  it('gives back an entry total that was stored before per-serving values were, from its unrounded quotient', () => {
    for (let cents = 0; cents <= 20_000; cents += 7) {
      const total = cents / 100
      for (const quantity of [0.5, 1.5, 2.62, 3, 7, 20]) {
        expect(totalOf(total / quantity, quantity)).toBe(total)
      }
    }
  })
})

describe('perServingValuesOf', () => {
  it('keeps typed per-serving values as they are', () => {
    const typed = {
      calories: 12.01,
      protein: 12.02,
      carbohydrate: null,
      fat: 0.01,
      fiber: 9_999,
      sugar: 0,
      sodium: null,
    }

    expect(perServingValuesOf(typed)).toEqual(typed)
  })

  it('rounds an unrounded quotient of an older entry to two decimals', () => {
    expect(
      perServingValuesOf({
        calories: 100 / 3,
        protein: 18.02 / 1.5,
        carbohydrate: null,
        fat: 6.01 / 0.5,
        fiber: null,
        sugar: null,
        sodium: null,
      }),
    ).toEqual({
      calories: 33.33,
      protein: 12.01,
      carbohydrate: null,
      fat: 12.02,
      fiber: null,
      sugar: null,
      sodium: null,
    })
  })
})

describe('toPerServingValue', () => {
  it.each([
    [80.066, 80.07],
    [6.834, 6.83],
    [0.9456, 0.95],
    [42, 42],
    [0.945, 0.95],
    [1.005, 1.01],
    [0.0000001, 0],
  ])('rounds a label value of %d to %d', (value, perServing) => {
    expect(toPerServingValue(value)).toBe(perServing)
  })

  it('always gives a value the food entry schema accepts', () => {
    for (let micros = 0; micros <= 100_000; micros += 7) {
      const calories = toPerServingValue(micros / 1000)
      expect(foodEntrySchema.shape.calories.safeParse(calories).success).toBe(true)
    }
  })
})
