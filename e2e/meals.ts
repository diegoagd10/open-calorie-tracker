import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { expect } from './auth'
import type { FoodFacts } from './food-facts.model'

export const logFood = async (
  page: Page,
  calories: number,
  { name = 'Rice', protein = 1, sugar = 1, hour = 0, daysAgo = 0 }: FoodFacts = {},
): Promise<string> => {
  const id = randomUUID()
  const zone = 'America/Chicago'
  const date = Temporal.Now.plainDateISO(zone).subtract({ days: daysAgo })
  const at = date.toZonedDateTime({ timeZone: zone, plainTime: { hour, minute: 1 } })
  const answer = await page.request.post('/api/meals', {
    data: {
      id,
      ingredients: [
        {
          name,
          servingSize: '1 cup',
          quantity: 1,
          calories,
          protein,
          carbohydrate: 1,
          fat: 1,
          sugar,
        },
      ],
      tap: { at: at.toInstant().toString(), date: date.toString(), timeZone: zone },
    },
    headers: { 'Idempotency-Key': randomUUID() },
  })
  expect(answer.status()).toBe(201)
  return id
}

export const clearMeals = async (page: Page, day: string = '/'): Promise<void> => {
  await page.goto(day)
  const meals = page.getByRole('list', { name: 'Meals' })
  for (const link of await meals.getByRole('link').all()) {
    const id = (await link.getAttribute('href'))?.split('/').at(-1)
    const answer = await page.request.delete(`/api/meals/${id}`, {
      headers: { 'Idempotency-Key': randomUUID() },
    })
    expect(answer.status()).toBe(204)
  }
}
