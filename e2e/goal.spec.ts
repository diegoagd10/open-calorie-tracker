import { expect, logIn, test } from './auth'
import { Result } from './goal.model'

test('saves and reads back a target weight', async ({ page }) => {
  await logIn(page)
  const data = { targetGrams: 70000 }
  const saved = await page.request.put('/api/goal', { data })
  expect(saved.status()).toBe(200)
  const invalid = await page.request.put('/api/goal', { data: { targetGrams: 0 } })
  expect(invalid.status()).toBe(400)
  const result = await page.request.get('/api/goal')
  expect(result.status()).toBe(200)
  expect(Result.parse(await result.json())).toEqual(data)
})

test('requires a session to write and read a target weight', async ({ page }) => {
  const saved = await page.request.put('/api/goal', { data: { targetGrams: 70000 } })
  expect(saved.status()).toBe(401)
  const result = await page.request.get('/api/goal')
  expect(result.status()).toBe(401)
})
