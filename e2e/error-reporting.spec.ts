import { expect, loginPage, test } from './auth'
import { startTemps } from './temps'

const BROKEN_DATABASE_URL = 'http://localhost:3202'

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
    await expect.poll(temps.received).toMatch(/"type":"event"[^\n]*\n[^\n]*"platform":"node"/)
    expect(temps.received()).not.toContain('private-session-value')
  })
})
