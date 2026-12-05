import { describe, expect, it } from 'vite-plus/test'
import { perServingOf, toPerServingValue, totalOf } from './food-amounts'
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

describe('perServingOf', () => {
  it.each([
    [36.06, 3, 12.02],
    [99.99, 3, 33.33],
    [0.2, 20, 0.01],
    [360, 2, 180],
  ])(
    'makes an entry total of %d with a quantity of %d a per-serving value of %d',
    (total, quantity, perServing) => {
      expect(perServingOf(total, quantity)).toBe(perServing)
    },
  )

  it('gives back every per-serving value with up to two decimals for whole quantities', () => {
    for (let cents = 0; cents <= 2_000; cents++) {
      const perServing = cents / 100
      for (let quantity = 1; quantity <= 20; quantity++) {
        expect(perServingOf(totalOf(perServing, quantity), quantity)).toBe(perServing)
      }
    }
  })

  it('rounds the per-serving value of an entry logged with a fractional quantity to two decimals', () => {
    expect(perServingOf(18.02, 1.5)).toBe(12.01)
  })

  it.each([
    [75, 0.5, 150],
    [6, 0.5, 12],
    [393, 2.62, 150],
    [31.44, 2.62, 12],
  ])('reads a total of %s at quantity %s as %s per serving', (total, quantity, perServing) => {
    expect(perServingOf(total, quantity)).toBe(perServing)
  })

  it('stores both 12.01 and 12.02 per serving as 6.01 at quantity 0.5', () => {
    expect([totalOf(12.01, 0.5), totalOf(12.02, 0.5)]).toEqual([6.01, 6.01])
  })

  it.todo('recovers distinct per-serving values of 12.01 and 12.02 at quantity 0.5')

  it('carries a missing nutrient through as missing', () => {
    expect(perServingOf(null, 3)).toBeNull()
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
