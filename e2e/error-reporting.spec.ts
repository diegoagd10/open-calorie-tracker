import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/libsql'
import {
  REQUEST_FAILURES,
  expect,
  homeTitle,
  logIn,
  loginPage,
  registrationPage,
  test,
} from './auth'
import { AccountSession } from './account-session.model'
import { Problem } from './problem.model'
import { startSeparateApp } from './separate-app'
import { startTemps } from './temps'
import { openWater, typeWater } from './water'

const BROKEN_DATABASE_URL = 'http://localhost:3202'
const UNEXPECTED: Problem = {
  status: 500,
  code: 'unexpected',
  detail: 'Something went wrong. Please try again later.',
}

const BROWSER_EVENT = /"type":"event"[^\n]*\n[^\n]*"platform":"javascript"/g
const REPORTED_SCRIPT = /app:\/\/(\/_next\/static\/[^"]+\.js)/g
const SERVER_EVENT = /"type":"event"[^\n]*\n[^\n]*"platform":"node"/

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

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`reports a tap that is not saved because its request ${name}`, async ({ page }) => {
      await using temps = await startTemps()
      await logIn(page)
      await page.route('**/api/water-entries', fail)

      await typeWater(page, '8 oz')

      await expect(page.getByText('Not saved')).toBeVisible()
      await expect.poll(temps.received).toMatch(BROWSER_EVENT)
    })

    test(`reports an amount that is not saved because its request ${name}`, async ({ page }) => {
      await using temps = await startTemps()
      await logIn(page)
      await typeWater(page, '8 oz')
      await openWater(page)
      await page.route('**/api/water-entries/*', fail)
      await page
        .getByRole('list', { name: 'Water you drank' })
        .getByRole('button', { name: /^Edit/ })
        .first()
        .click()
      await page.getByRole('textbox', { name: 'Amount (fl oz)' }).fill('12')

      await page.getByRole('button', { name: 'Save', exact: true }).click()

      await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(UNEXPECTED.detail)
      await expect.poll(temps.received).toMatch(BROWSER_EVENT)
    })
  }

  test('serves the source maps that name our file for a tap that is not saved', async ({
    page,
  }) => {
    await using temps = await startTemps()
    await logIn(page)
    await page.route('**/api/water-entries', (route) => route.abort())
    await typeWater(page, '8 oz')
    await expect.poll(temps.received).toMatch(BROWSER_EVENT)

    const scripts = new Set([...temps.received().matchAll(REPORTED_SCRIPT)].map(([, path]) => path))
    const maps = await Promise.all(
      [...scripts].map(async (path) => (await page.request.get(`${path}.map`)).text()),
    )

    expect(maps.join()).toContain('app/(daily-log)/_lib/use-water-log.ts')
  })

  test('reports a tap made without a connection once the page opens with one', async ({
    page,
    context,
  }) => {
    await using temps = await startTemps()
    await logIn(page)
    await context.setOffline(true)
    await typeWater(page, '8 oz')
    await expect(page.getByText('Not saved')).toBeVisible()

    await context.setOffline(false)
    await page.reload()

    await expect.poll(temps.received).toMatch(BROWSER_EVENT)
  })

  test('does not report a request that the server refuses with a known problem', async ({
    page,
  }) => {
    await using temps = await startTemps()
    await logIn(page)
    const refusal: Problem = { status: 404, code: 'not_found', detail: 'No such water entry' }
    await page.route('**/api/water-entries', (route) =>
      route.fulfill({ status: 404, contentType: 'application/problem+json', json: refusal }),
    )
    await typeWater(page, '8 oz')
    await expect(page.getByText('Not saved')).toBeVisible()

    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('Temps marker')
      })
    })

    await expect.poll(temps.received).toContain('Temps marker')
    expect(temps.received().match(BROWSER_EVENT)).toHaveLength(1)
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

    test('names our file and line in the report and the logs of a failed save', async ({
      page,
    }, testInfo) => {
      await using temps = await startTemps()
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      await page.goto(`${app.url}/register`)
      await registrationPage(page).create.click()
      await expect(homeTitle(page)).toBeVisible()

      await drizzle(app.database).transaction(async () => {
        const failed = await page.request.post(`${app.url}/api/water-entries`, {
          data: { amount: 8 },
          headers: { 'Idempotency-Key': randomUUID() },
        })
        expect(failed.status()).toBe(500)
        await expect.poll(temps.received).toMatch(SERVER_EVENT)
      })

      expect(temps.received()).toMatch(/_lib\/water-entries\.ts"[^}]*"lineno":\d+/)
      expect(app.logs()).toMatch(/_lib\/water-entries\.ts:\d+:\d+/)
    })

    test('keeps the account, the address and the amount out of the report and the logs', async ({
      page,
    }, testInfo) => {
      await using temps = await startTemps()
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      await page.goto(`${app.url}/register`)
      await registrationPage(page).create.click()
      await expect(homeTitle(page)).toBeVisible()
      const address = '203.0.113.77'
      const amount = 123.4
      const session = await page.request.get(`${app.url}/api/auth/get-session`)
      const account = AccountSession.parse(await session.json()).user.id

      await drizzle(app.database).transaction(async () => {
        const failed = await page.request.post(`${app.url}/api/water-entries`, {
          data: { amount },
          headers: { 'Idempotency-Key': randomUUID(), 'x-forwarded-for': address },
        })
        expect(failed.status()).toBe(500)
        await expect.poll(temps.received).toMatch(SERVER_EVENT)
      })

      for (const text of [temps.received(), app.logs()]) {
        expect(text).toContain('database is locked')
        for (const value of [account, address]) expect(text).not.toContain(value)
        expect(text).not.toMatch(/(?<!\d)123\.4(?!\d)/)
      }
    })
  })
})
