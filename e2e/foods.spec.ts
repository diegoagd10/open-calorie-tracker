import { expect, logIn, test } from './auth'
import { Result } from './foods.model'

test('saves and reads back a food with calories', async ({ page }) => {
  await logIn(page)
  const data = { name: 'Oats', calories: 150 }
  const saved = await page.request.post('/api/foods', { data })
  expect(saved.status()).toBe(201)
  const invalid = await page.request.post('/api/foods', { data: { name: 'Oats', calories: -1 } })
  expect(invalid.status()).toBe(400)
  const result = await page.request.get('/api/foods')
  expect(result.status()).toBe(200)
  expect(Result.parse(await result.json())).toEqual({ foods: [data] })
})

test('requires a session to write and read a food with calories', async ({ page }) => {
  const saved = await page.request.post('/api/foods', { data: { name: 'Oats', calories: 150 } })
  expect(saved.status()).toBe(401)
  const result = await page.request.get('/api/foods')
  expect(result.status()).toBe(401)
})
