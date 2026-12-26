import { randomUUID } from 'node:crypto'
import type { Locator, Page } from '@playwright/test'
import { expect } from './auth'
import { TIME_ZONE } from './clock'
import type { FoodFacts } from './food-facts.model'
import { newRequest } from './requests'

export const meals = (page: Page): Locator =>
  page.getByRole('list', { name: 'Meals' }).getByRole('listitem')

export const nutrients = (page: Page): Locator =>
  page.getByRole('region', { name: 'Calories and nutrients' })

export const logFood = async (
  page: Page,
  calories: number,
  { name = 'Rice', protein = 1, sugar = 1, hour = 0, daysAgo = 0 }: FoodFacts = {},
): Promise<string> => {
  const id = randomUUID()
  const date = Temporal.Now.plainDateISO(TIME_ZONE).subtract({ days: daysAgo })
  const at = date.toZonedDateTime({ timeZone: TIME_ZONE, plainTime: { hour, minute: 1 } })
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
      tap: { at: at.toInstant().toString(), date: date.toString(), timeZone: TIME_ZONE },
    },
    headers: newRequest(),
  })
  expect(answer.status()).toBe(201)
  return id
}

export const clearMeals = async (page: Page, day: string = '/'): Promise<void> => {
  await page.goto(day)
  for (const link of await meals(page).getByRole('link').all()) {
    const id = (await link.getAttribute('href'))?.split('/').at(-1)
    const answer = await page.request.delete(`/api/meals/${id}`, { headers: newRequest() })
    expect(answer.status()).toBe(204)
  }
}
