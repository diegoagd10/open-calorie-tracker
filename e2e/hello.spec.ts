import { expect, test } from '@playwright/test'
import { header, homeTitle, logIn, logOutButton } from './auth'

test('the home page shows the message it gets from the API', async ({ page }) => {
  await logIn(page)

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hello, world!')
})

test('the hello API answers GET with JSON and rejects POST', async ({ page }) => {
  await logIn(page)

  const answer = await page.request.get('/api/hello')
  expect(answer.status()).toBe(200)
  expect(await answer.json()).toEqual({ message: 'Hello, world!' })

  const rejected = await page.request.post('/api/hello')
  expect(rejected.status()).toBe(405)
})

test('the hello API answers 401 without a session', async ({ request }) => {
  const answer = await request.get('/api/hello')

  expect(answer.status()).toBe(401)
})

test('the home page has a bar with the logo and a Settings link, and no Log out', async ({
  page,
}) => {
  await logIn(page)
  const bar = header(page)

  await expect(bar.logo).toBeVisible()
  await expect(bar.settings).toBeVisible()
  await expect(logOutButton(page)).toHaveCount(0)
})

test('the Settings link in the bar opens Settings', async ({ page }) => {
  await logIn(page)

  await header(page).settings.click()

  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(homeTitle(page)).toHaveCount(0)
})
