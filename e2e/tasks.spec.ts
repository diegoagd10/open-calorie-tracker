import { expect, logIn, test } from './auth'
import { Result } from './tasks.model'

test('saves and reads back a personal task', async ({ page }) => {
  await logIn(page)
  const data = { title: 'Plan lunch' }
  const saved = await page.request.post('/api/tasks', { data })
  expect(saved.status()).toBe(201)
  const invalid = await page.request.post('/api/tasks', { data: { title: '   ' } })
  expect(invalid.status()).toBe(400)
  const result = await page.request.get('/api/tasks')
  expect(result.status()).toBe(200)
  expect(Result.parse(await result.json())).toEqual({ tasks: [data] })
})

test('requires a session to write and read a personal task', async ({ page }) => {
  const saved = await page.request.post('/api/tasks', { data: { title: 'Plan lunch' } })
  expect(saved.status()).toBe(401)
  const result = await page.request.get('/api/tasks')
  expect(result.status()).toBe(401)
})
