import { expect, test } from '@playwright/test'

test('the home page shows the message it gets from the API', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hello, world!')
})

test('the hello API answers GET with JSON and rejects POST', async ({ request }) => {
  const answer = await request.get('/api/hello')
  expect(answer.status()).toBe(200)
  expect(await answer.json()).toEqual({ message: 'Hello, world!' })

  const rejected = await request.post('/api/hello')
  expect(rejected.status()).toBe(405)
})
