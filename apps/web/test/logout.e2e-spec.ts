import { GENERIC_ERROR_MESSAGE } from '@open-calorie-tracker/shared'
import { type Browser, type BrowserContext, type Page, type Route, chromium } from 'playwright'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test'
import type { Database } from '../../api/src/db/database'
import { alertIn, box, eventually, sameRow } from './browser'
import { homePage, openHome } from './daily-log'
import { clearFault, injectFault } from './fault-proxy'
import { INVALID_TOKENS, SEEDED, SEED_USER } from './fixtures'
import { header } from './header'
import { connectDatabase, sessionCookie, signedInPage } from './session'

const { proxyUrl: PROXY_URL, webUrl: WEB_URL } = SEEDED

const LOGOUT_URL = `${WEB_URL}/api/logout`

it('summarizes a session cookie without exposing its value', async () => {
  const context = {
    cookies: async () => [
      {
        name: 'access_token',
        value: 'synthetic-marker',
        domain: 'localhost',
        path: '/',
        expires: 1_800_000_000,
        httpOnly: true,
        secure: true,
        sameSite: 'Strict' as const,
      },
    ],
  }

  expect(await sessionCookie(context)).toEqual({
    path: '/',
    expires: 1_800_000_000,
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
  })
})

describe('Log out (e2e)', () => {
  let browser: Browser
  let database: Database
  let context: BrowserContext
  let page: Page
  let username: string
  let token: string
  let home: ReturnType<typeof homePage>
  let banner: ReturnType<typeof header>

  beforeAll(async () => {
    browser = await chromium.launch()
    database = await connectDatabase()
  })

  afterAll(async () => {
    database.close()
    await browser.close()
  })

  beforeEach(async () => {
    ;({ context, page, username, token } = await signedInPage(browser, database))
    home = homePage(page)
    banner = header(page)
  })

  afterEach(async () => {
    await clearFault(PROXY_URL, username)
    await context.close()
  })

  const openLoadedHome = async () => {
    await openHome(page)
    await expect.poll(() => home.summary('Calories').isVisible(), eventually).toBe(true)
  }

  const logOut = async () => {
    await openLoadedHome()
    await banner.logOut().click()
    await page.waitForURL(`${WEB_URL}/login`)
  }

  const loginForm = () => page.getByRole('form', { name: 'Log in' })

  const sessionSetCookie = (response: Response) => {
    const header = response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith('access_token='))
    if (header === undefined) return undefined
    const [pair, ...attributes] = header.split(';').map((part) => part.trim().toLowerCase())
    return {
      empty: pair === 'access_token=',
      expiresImmediately: attributes.includes('max-age=0'),
      root: attributes.includes('path=/'),
      httpOnly: attributes.includes('httponly'),
      secure: attributes.includes('secure'),
      strict: attributes.includes('samesite=strict'),
    }
  }

  const postLogout = (cookie?: string) =>
    fetch(LOGOUT_URL, {
      method: 'POST',
      headers: cookie === undefined ? {} : { Cookie: `access_token=${cookie}` },
      redirect: 'manual',
    })

  describe('the button', () => {
    it('shows Log out on the right of the header, in the same row as the logo', async () => {
      await openLoadedHome()

      expect(await banner.logOut().textContent()).toBe('Log out')
      const logo = await box(banner.logo())
      expect((await box(banner.logOut())).x).toBeGreaterThan(logo.x + logo.width)
      expect(await sameRow(banner.logo(), banner.logOut())).toBe(true)
    })

    it.each([390, 1280])('shows Log out in a %i px wide window', async (width) => {
      await page.setViewportSize({ width, height: 844 })

      await openLoadedHome()

      expect(await banner.logOut().isVisible()).toBe(true)
      const button = await box(banner.logOut())
      expect(button.x + button.width).toBeLessThanOrEqual(width)
    })
  })

  describe('logging out', () => {
    it('deletes the session cookie and shows the login form', async () => {
      await logOut()

      expect(await sessionCookie(context)).toBeUndefined()
      expect(await loginForm().isVisible()).toBe(true)
    })

    it('sends / to /login afterwards', async () => {
      await logOut()

      await page.goto(`${WEB_URL}/`)

      expect(page.url()).toBe(`${WEB_URL}/login`)
    })

    it('does not bring the Food Log back with the Back button', async () => {
      await logOut()

      await page.goBack()

      expect(page.url()).not.toBe(`${WEB_URL}/`)
      expect(await home.title().isVisible()).toBe(false)
    })

    it('lets the user log in again', async () => {
      await logOut()

      await page.getByLabel('Username').fill(username)
      await page.getByLabel('Password').fill(SEED_USER.password)
      await page.getByRole('button', { name: 'Log in' }).click()
      await page.waitForURL(`${WEB_URL}/`)

      await expect.poll(() => home.summary('Calories').isVisible(), eventually).toBe(true)
    })

    it('disables the button while logging out, so a double click sends one request', async () => {
      let requests = 0
      let release = () => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route(LOGOUT_URL, async (route) => {
        requests += 1
        await released
        await route.continue()
      })
      await openLoadedHome()

      await banner.logOut().dblclick()

      expect(await banner.logOut().isDisabled()).toBe(true)
      release()
      await page.waitForURL(`${WEB_URL}/login`)
      expect(requests).toBe(1)
    })
  })

  describe('the /api/logout route', () => {
    it('answers 204 and deletes the session cookie', async () => {
      const response = await postLogout(token)

      expect(response.status).toBe(204)
      expect(sessionSetCookie(response)).toEqual({
        empty: true,
        expiresImmediately: true,
        root: true,
        httpOnly: true,
        secure: true,
        strict: true,
      })
    })

    it('answers 204 without a session cookie', async () => {
      const response = await postLogout()

      expect(response.status).toBe(204)
    })

    it.each(INVALID_TOKENS)('answers 204 when the session token %s', async (_case, invalid) => {
      const response = await postLogout(await invalid())

      expect(response.status).toBe(204)
    })

    it('answers 405 to GET and keeps the session cookie', async () => {
      const response = await fetch(LOGOUT_URL, {
        headers: { Cookie: `access_token=${token}` },
        redirect: 'manual',
      })

      expect(response.status).toBe(405)
      expect(sessionSetCookie(response)).toBeUndefined()
    })
  })

  describe('failures', () => {
    it.each([
      ['fails with a network error', (route: Route) => route.abort()],
      ['answers 500', (route: Route) => route.fulfill({ status: 500 })],
    ])('stays on the Food Log when the request %s', async (_case, fail) => {
      await page.route(LOGOUT_URL, fail)
      await openLoadedHome()

      await banner.logOut().click()

      await expect
        .poll(() => alertIn(page).filter({ hasText: GENERIC_ERROR_MESSAGE }).count(), eventually)
        .toBe(1)
      expect(page.url()).toBe(`${WEB_URL}/`)
      expect(await home.summary('Calories').isVisible()).toBe(true)
      expect(await banner.logOut().isEnabled()).toBe(true)
      expect(await sessionCookie(context)).toBeDefined()
    })

    it('logs out while the API is down', async () => {
      await openLoadedHome()
      await injectFault(PROXY_URL, 'connection-reset', username)

      await banner.logOut().click()
      await page.waitForURL(`${WEB_URL}/login`)

      expect(await sessionCookie(context)).toBeUndefined()
    })
  })
})
