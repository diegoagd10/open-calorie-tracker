import { describe, expect, it } from 'vite-plus/test'

import { listMeals } from '../../_lib/meals'
import { GET } from './route'

describe('GET /api/meals', () => {
  it('returns every meal and the calorie total', async () => {
    const res = GET()

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ meals: listMeals(), totalCalories: 1530 })
  })
})
