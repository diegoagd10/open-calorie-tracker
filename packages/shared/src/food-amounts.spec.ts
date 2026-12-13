import { describe, expect, it } from 'vite-plus/test'
import { toPerServingValue, totalOf } from './food-amounts'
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
    [10.03, 1.5, 15.05],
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

  it('rounds the entry total of both 12.01 and 12.02 per serving at quantity 0.5 to 6.01', () => {
    expect([totalOf(12.01, 0.5), totalOf(12.02, 0.5)]).toEqual([6.01, 6.01])
  })

  it('carries a missing nutrient through as missing', () => {
    expect(totalOf(null, 3)).toBeNull()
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
