import type { Page } from '@playwright/test'
import {
  PROTECTED_PAGES,
  PROTECTED_PATHS,
  SIGN_IN_FAILED_MESSAGE,
  expect,
  expectSessionCookie,
  header,
  homeTitle,
  logIn,
  logOut,
  loginPage,
  openSettings,
  routePosts,
  sessionCookies,
  settingsTitle,
  tamperSession,
  test,
} from './auth'

const expectHomePage = async (page: Page) => {
  await expect(page).toHaveURL('/')
  await expect(homeTitle(page)).toBeVisible()
}

const expectLoginPage = async (page: Page, requestedPath = '/') => {
  await expect(page).toHaveURL(requestedPath === '/settings' ? '/login?from=%2Fsettings' : '/login')
  await expect(loginPage(page).signIn).toBeVisible()
  await expect(homeTitle(page)).toHaveCount(0)
  await expect(settingsTitle(page)).toHaveCount(0)
}

test.describe('session', () => {
  test.describe('without a session', () => {
    for (const path of [...PROTECTED_PATHS, '/register', '/reports/2026.12']) {
      test(`sends ${path} to the login page, never to registration`, async ({ page }) => {
        await page.goto(path)

        await expectLoginPage(page, path)
      })
    }

    test('shows the login form at /login', async ({ page }) => {
      await page.goto('/login')

      await expectLoginPage(page)
    })

    test('returns to Settings after a failed sign-in and a retry', async ({ page }) => {
      await page.goto('/settings')
      await routePosts(page, (route) => route.abort())
      await loginPage(page).signIn.click()
      await expect(loginPage(page).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)

      await page.unrouteAll()
      await loginPage(page).signIn.click()

      await expect(page).toHaveURL('/settings')
      await expect(settingsTitle(page)).toBeVisible()
    })

    for (const query of ['from=https://example.org', 'from=/settings&from=/']) {
      test(`opens home after sign-in for /login?${query}`, async ({ page }) => {
        await page.goto(`/login?${query}`)
        await loginPage(page).signIn.click()

        await expectHomePage(page)
      })
    }

    test('requires a session before resolving an unknown API route', async ({ request }) => {
      const answer = await request.get('/api/reports', { maxRedirects: 0 })

      expect(answer.status()).toBe(401)
      expect(await answer.json()).toEqual({ message: 'Sign in first' })
    })

    test('the hello API answers 401', async ({ request }) => {
      const answer = await request.get('/api/hello')

      expect(answer.status()).toBe(401)
    })
  })

  test.describe('with a session', () => {
    test.beforeEach(async ({ page }) => {
      await logIn(page)
    })

    for (const { path, title } of PROTECTED_PAGES) {
      test(`stays on ${path} after a reload`, async ({ page }) => {
        await page.goto(path)

        await page.reload()

        await expect(page).toHaveURL(path)
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
      })
    }

    test('returns to Settings after the session expires on the home page', async ({
      page,
      context,
    }) => {
      const [session] = await sessionCookies(context)
      await context.addCookies([{ ...session, expires: 1 }])

      await header(page).settings.click()
      await loginPage(page).signIn.click()

      await expect(page).toHaveURL('/settings')
      await expect(settingsTitle(page)).toBeVisible()
    })

    test('opens the home page in a new tab without logging in again', async ({ context }) => {
      const tab = await context.newPage()

      await tab.goto('/')

      await expectHomePage(tab)
    })

    for (const path of ['/login', '/register']) {
      test(`sends ${path} straight to the home page`, async ({ page }) => {
        await page.goto(path)

        await expectHomePage(page)
      })
    }
  })

  test('is kept in an HTTP-only, secure, same-site cookie that lasts 30 days', async ({
    page,
    context,
  }) => {
    const signedInAt = Date.now() / 1000

    await logIn(page)

    await expectSessionCookie(context, signedInAt)
  })

  test.describe('with a cookie that is not a real session', () => {
    test.beforeEach(async ({ page, context }) => {
      await logIn(page)
      await tamperSession(context, 'not-a-session')
    })

    for (const path of PROTECTED_PATHS) {
      test(`sends ${path} to the login page`, async ({ page }) => {
        await page.goto(path)

        await expectLoginPage(page, path)
      })
    }

    test('shows the login form at /login', async ({ page }) => {
      await page.goto('/login')

      await expectLoginPage(page)
    })
  })

  test.describe('after logging out', () => {
    test.beforeEach(async ({ page }) => {
      await logIn(page)
      await openSettings(page)
    })

    for (const path of PROTECTED_PATHS) {
      test(`sends ${path} to the login page`, async ({ page }) => {
        await logOut(page)

        await page.goto(path)

        await expectLoginPage(page, path)
      })
    }

    test('the old cookie no longer opens the home page', async ({ page, context }) => {
      const cookies = await context.cookies()
      await logOut(page)

      await context.addCookies(cookies)
      await page.goto('/')

      await expectLoginPage(page)
    })

    test('the Back button does not bring Settings or the home page back', async ({ page }) => {
      await logOut(page)

      await page.goBack()

      await expectLoginPage(page)
    })
  })
})
