import { describe, expect, it } from 'vite-plus/test'

import { listMeals, totalCalories } from './meals'

describe('meals', () => {
  it('lists meals with calories', () => {
    const meals = listMeals()

    expect(meals.length).toBeGreaterThan(0)
    for (const meal of meals) expect(meal.calories).toBeGreaterThan(0)
  })

  it('sums calories', () => {
    expect(totalCalories(listMeals())).toBe(1530)
    expect(totalCalories([])).toBe(0)
  })
})
