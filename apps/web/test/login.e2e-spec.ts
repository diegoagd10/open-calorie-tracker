import {
  GENERIC_ERROR_MESSAGE,
  MAX_FAILED_ATTEMPTS,
  PASSWORD_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
} from '@open-calorie-tracker/shared'
import { type Browser, type Page, chromium } from 'playwright'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test'
import { actionResult, alertIn, routeActions } from './browser'
import { clearFault, injectFault, receivedRequests } from './fault-proxy'
import { SEEDED, SEED_USER } from './fixtures'
import { sessionCookie } from './session'

const { proxyUrl: PROXY_URL, webUrl: WEB_URL } = SEEDED

describe('Login page (e2e)', () => {
  let browser: Browser
  let page: Page
  let postRequests: string[]

  beforeAll(async () => {
    browser = await chromium.launch()
  })

  afterAll(async () => {
    await browser.close()
  })

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage()
    page.setDefaultTimeout(5_000)
    postRequests = []
    page.on('request', (request) => {
      if (request.method() === 'POST') postRequests.push(request.url())
    })
    await page.goto(`${WEB_URL}/login`)
  })

  afterEach(async () => {
    await clearFault(PROXY_URL, SEED_USER.username)
    await page.context().close()
  })

  const usernameField = () => page.getByLabel('Username')
  const passwordField = () => page.getByLabel('Password')
  const submitButton = () => page.getByRole('button', { name: 'Log in' })

  const fill = async (username: string, password: string) => {
    await usernameField().fill(username)
    await passwordField().fill(password)
  }

  const submit = async (username: string, password: string) => {
    await fill(username, password)
    const [response] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === 'POST'),
      submitButton().click(),
    ])
    return actionResult(response)
  }

  const alertText = () => alertIn(page.getByRole('form', { name: 'Log in' })).textContent()

  it('renders the username and password fields', async () => {
    expect(await usernameField().getAttribute('type')).toBe('text')
    expect(await passwordField().getAttribute('type')).toBe('password')
    expect(await submitButton().isVisible()).toBe(true)
  })

  it('does not show the Log out button', async () => {
    expect(await page.getByRole('button', { name: 'Log out' }).count()).toBe(0)
  })

  describe('client-side validation', () => {
    it('enables the login button only once both fields are filled in', async () => {
      expect(await submitButton().isDisabled()).toBe(true)

      await fill(SEED_USER.username, SEED_USER.password)

      expect(await submitButton().isDisabled()).toBe(false)
    })

    it.each([
      ['an empty username', '', SEED_USER.password],
      ['an empty password', SEED_USER.username, ''],
    ])('keeps the login button disabled with %s', async (_case, username, password) => {
      await fill(username, password)
      await passwordField().press('Enter')

      expect(await submitButton().isDisabled()).toBe(true)
      expect(postRequests).toEqual([])
    })

    it('drops anything but letters and numbers typed into the username', async () => {
      await usernameField().pressSequentially('Ana_1 é-ñ!2')

      expect(await usernameField().inputValue()).toBe('Ana12')
    })

    it('drops anything but letters and numbers pasted into the username', async () => {
      await usernameField().focus()
      await page.keyboard.insertText('josé.peña')

      expect(await usernameField().inputValue()).toBe('jospea')
    })

    it.each([
      ['username', usernameField, USERNAME_MAX_LENGTH],
      ['password', passwordField, PASSWORD_MAX_LENGTH],
    ])('stops typing in the %s at its maximum length', async (_case, field, maxLength) => {
      await field().focus()
      await page.keyboard.insertText('a'.repeat(maxLength))
      await field().press('b')

      expect(await field().inputValue()).toBe('a'.repeat(maxLength))
    })

    it.each([
      ['username', usernameField, USERNAME_MAX_LENGTH],
      ['password', passwordField, PASSWORD_MAX_LENGTH],
    ])(
      'truncates text pasted into the %s to its maximum length',
      async (_case, field, maxLength) => {
        await field().focus()
        await page.keyboard.insertText('a'.repeat(maxLength) + 'b'.repeat(10))

        expect(await field().inputValue()).toBe('a'.repeat(maxLength))
      },
    )
  })

  it('logs in, stores the session in a secure HTTP-only cookie and redirects home', async () => {
    const loggedInAt = Date.now() / 1000

    expect(await submit(SEED_USER.username, SEED_USER.password)).toEqual({ ok: true })
    await page.waitForURL(`${WEB_URL}/`)

    const cookie = await sessionCookie(page.context())
    expect(cookie?.httpOnly).toBe(true)
    expect(cookie?.secure).toBe(true)
    expect(cookie?.sameSite).toBe('Strict')
    expect(cookie?.path).toBe('/')
    expect(cookie?.expires).toBeCloseTo(loggedInAt + 30 * 24 * 60 * 60, -1)
    expect((await page.context().cookies()).length).toBe(1)
    expect(await page.evaluate(() => document.cookie.includes('access_token='))).toBe(false)
  })

  it('shows an error and sets no cookie when the credentials are wrong', async () => {
    expect(await submit(SEED_USER.username, 'wrong-password')).toEqual({ ok: false, status: 401 })

    expect(await alertText()).toBe('Invalid username or password')
    expect(page.url()).toBe(`${WEB_URL}/login`)
    expect(await sessionCookie(page.context())).toBeUndefined()
  })

  it('tells the user when the account gets locked', async () => {
    for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt++) {
      await submit('locked-user', 'wrong-password')
    }

    expect(await alertText()).toBe(
      'Your account has been locked after too many failed login attempts. Please try again later.',
    )
    expect(await sessionCookie(page.context())).toBeUndefined()
  })

  it('refuses input the form would block without calling the API', async () => {
    const before = (await receivedRequests(PROXY_URL, SEED_USER.username)).length
    await routeActions(
      page,
      (route) =>
        route.continue({
          postData: JSON.stringify([{ username: SEED_USER.username, password: 'x'.repeat(1000) }]),
        }),
      { times: 1 },
    )

    expect(await submit(SEED_USER.username, SEED_USER.password)).toEqual({ ok: false, status: 400 })
    expect(await alertText()).toBe(GENERIC_ERROR_MESSAGE)
    expect((await receivedRequests(PROXY_URL, SEED_USER.username)).length).toBe(before)
    expect(await sessionCookie(page.context())).toBeUndefined()
  })

  describe('backend failures', () => {
    it('shows a generic error when the backend responds 500', async () => {
      await injectFault(PROXY_URL, { status: 500 }, SEED_USER.username)

      await submit(SEED_USER.username, SEED_USER.password)

      expect(await alertText()).toBe(GENERIC_ERROR_MESSAGE)
      expect(page.url()).toBe(`${WEB_URL}/login`)
      expect(await sessionCookie(page.context())).toBeUndefined()
    })

    it('shows a generic error when the backend is unreachable', async () => {
      await injectFault(PROXY_URL, 'connection-reset', SEED_USER.username)

      await submit(SEED_USER.username, SEED_USER.password)

      expect(await alertText()).toBe(GENERIC_ERROR_MESSAGE)
      expect(page.url()).toBe(`${WEB_URL}/login`)
      expect(await sessionCookie(page.context())).toBeUndefined()
    })
  })
})
