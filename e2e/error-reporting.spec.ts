import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/libsql'
import { expect, homeTitle, loginPage, registrationPage, test } from './auth'
import { Problem } from './problem.model'
import { startSeparateApp } from './separate-app'
import { startTemps } from './temps'

const BROKEN_DATABASE_URL = 'http://localhost:3202'
const UNEXPECTED: Problem = {
  status: 500,
  code: 'unexpected',
  detail: 'Something went wrong. Please try again later.',
}

test.describe('error reporting', () => {
  test('sends an uncaught browser error to Temps', async ({ page }) => {
    await using temps = await startTemps()
    await page.goto('/login')
    await expect(loginPage(page).signIn).toBeVisible()

    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('Temps browser test')
      })
    })

    await expect.poll(temps.received).toMatch(/"type":"event"[^\n]*\n[^\n]*"Temps browser test"/)
  })

  test('sends a server error to Temps without the session cookie', async ({ request }) => {
    await using temps = await startTemps()

    const answer = await request.get(`${BROKEN_DATABASE_URL}/api/hello`, {
      headers: { Cookie: 'better-auth.session_token=private-session-value' },
    })

    expect(answer.status()).toBe(500)
    expect(answer.headers()['content-type']).toBe('application/problem+json')
    expect(Problem.parse(await answer.json())).toEqual(UNEXPECTED)
    await expect.poll(temps.received).toMatch(/"type":"event"[^\n]*\n[^\n]*"platform":"node"/)
    expect(temps.received()).not.toContain('private-session-value')
  })

  test.describe('in an app with its own database', () => {
    test.use({ storedPasskey: false })

    test('answers a failed save with an unexpected problem, reports it and accepts the same request later', async ({
      page,
    }, testInfo) => {
      await using temps = await startTemps()
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      await page.goto(`${app.url}/register`)
      await registrationPage(page).create.click()
      await expect(homeTitle(page)).toBeVisible()
      const save = { data: { amount: 8 }, headers: { 'Idempotency-Key': randomUUID() } }

      await drizzle(app.database).transaction(async () => {
        const failed = await page.request.post(`${app.url}/api/water-entries`, save)
        expect(failed.status()).toBe(500)
        expect(failed.headers()['content-type']).toBe('application/problem+json')
        expect(Problem.parse(await failed.json())).toEqual(UNEXPECTED)
      })

      await expect.poll(temps.received).toMatch(/"type":"event"[^\n]*\n[^\n]*"platform":"node"/)
      const saved = await page.request.post(`${app.url}/api/water-entries`, save)
      expect(saved.status()).toBe(201)
    })
  })
})
