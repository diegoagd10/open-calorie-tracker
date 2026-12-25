import type { Page } from '@playwright/test'
import {
  PROTECTED_PAGES,
  PROTECTED_PATHS,
  SIGN_IN_FAILED_MESSAGE,
  expect,
  expectSessionCookie,
  homeTitle,
  logIn,
  logOut,
  loginPage,
  openSettings,
  routePosts,
  sessionCookies,
  tamperSession,
  test,
} from './auth'
import { Problem } from './problem.model'

import type { PrivatePage } from './pages.model'
import { typeWater } from './water'

const expectPrivatePage = async (page: Page, { path, title }: PrivatePage): Promise<void> => {
  await expect(page).toHaveURL(path)
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
}

const expectHomePage = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL('/')
  await expect(homeTitle(page)).toBeVisible()
}

const expectLoginPage = async (page: Page, requestedPath: string = '/'): Promise<void> => {
  const remember = requestedPath !== '/' && PROTECTED_PATHS.includes(requestedPath)
  const query = remember ? '?' + new URLSearchParams({ from: requestedPath }) : ''
  await expect(page).toHaveURL('/login' + query)
  await expect(loginPage(page).signIn).toBeVisible()
  for (const { title } of PROTECTED_PAGES) {
    await expect(page.getByRole('heading', { level: 1, name: title })).toHaveCount(0)
  }
}

const signInAndExpectPage = async (page: Page, destination: PrivatePage): Promise<void> => {
  await expectLoginPage(page, destination.path)
  await loginPage(page).signIn.click()
  await expectPrivatePage(page, destination)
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

    for (const destination of PROTECTED_PAGES) {
      test(`returns to the requested private page ${destination.path} after a sign-in retry`, async ({
        page,
      }) => {
        await page.goto(destination.path)
        await routePosts(page, (route) => route.abort())
        await loginPage(page).signIn.click()
        await expect(loginPage(page).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)

        await page.unrouteAll()
        await signInAndExpectPage(page, destination)
      })
    }

    for (const query of ['from=https://example.org', 'from=/settings&from=/']) {
      test(`opens home after sign-in for /login?${query}`, async ({ page }) => {
        await page.goto(`/login?${query}`)
        await loginPage(page).signIn.click()

        await expectHomePage(page)
      })
    }

    for (const [use, rel, type] of [
      ['browser tab', 'icon', 'image/svg+xml'],
      ['iPhone home screen', 'apple-touch-icon', 'image/png'],
    ] as const) {
      test(`gives the ${use} icon to a signed-out device`, async ({ page, request }) => {
        await page.goto('/login')
        const link = page.locator(`link[rel="${rel}"]`)
        await expect(link).toHaveCount(1)

        const answer = await request.get((await link.getAttribute('href')) ?? '', {
          maxRedirects: 0,
        })

        expect(answer.status()).toBe(200)
        expect(answer.headers()['content-type']).toBe(type)
      })
    }

    test('requires a session before resolving an unknown API route', async ({ request }) => {
      const answer = await request.get('/api/reports', { maxRedirects: 0 })

      expect(answer.status()).toBe(401)
      expect(answer.headers()['content-type']).toBe('application/problem+json')
      expect(Problem.parse(await answer.json())).toEqual({
        status: 401,
        code: 'signed_out',
        detail: 'Sign in first',
      })
    })

    for (const [method, path] of [
      ['GET', '/api/docs'],
      ['GET', '/api/openapi.json'],
      ['POST', '/api/water-entries'],
      ['PATCH', '/api/water-entries/1'],
      ['DELETE', '/api/water-entries/1'],
    ] as const) {
      test(`answers 401 to ${method} ${path}`, async ({ request }) => {
        const answer = await request.fetch(path, { method, maxRedirects: 0 })

        expect(answer.status()).toBe(401)
        expect(answer.headers()['content-type']).toBe('application/problem+json')
        expect(Problem.parse(await answer.json())).toEqual({
          status: 401,
          code: 'signed_out',
          detail: 'Sign in first',
        })
      })
    }
  })

  test.describe('with a session', () => {
    test.beforeEach(async ({ page }) => {
      await logIn(page)
    })

    for (const source of PROTECTED_PAGES) {
      test(`stays on ${source.path} after a reload`, async ({ page }) => {
        await page.goto(source.path)
        await page.reload()

        await expectPrivatePage(page, source)
      })
    }

    for (const source of PROTECTED_PAGES) {
      for (const destination of PROTECTED_PAGES) {
        test(`returns to the requested private page ${destination.path} after the session expires on ${source.path}`, async ({
          page,
          context,
        }) => {
          await page.goto(source.path)
          await expectPrivatePage(page, source)
          const [session] = await sessionCookies(context)
          if (!session) throw new Error('Missing session cookie')
          await context.addCookies([{ ...session, expires: 1 }])

          if (source.path === destination.path) await page.reload()
          else await page.getByRole('banner').locator(`a[href="${destination.path}"]`).click()

          await signInAndExpectPage(page, destination)
        })
      }
    }

    test('sends the user to the login page when the session expires before adding water', async ({
      page,
      context,
    }) => {
      const [session] = await sessionCookies(context)
      if (!session) throw new Error('Missing session cookie')
      await context.addCookies([{ ...session, expires: 1 }])

      await typeWater(page, '8 oz')

      await signInAndExpectPage(page, { path: '/', title: 'Daily Log' })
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

    for (const destination of PROTECTED_PAGES) {
      test(`returns to the requested private page ${destination.path} after an invalid session`, async ({
        page,
      }) => {
        await page.goto(destination.path)

        await signInAndExpectPage(page, destination)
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

    for (const destination of PROTECTED_PAGES) {
      test(`returns to the requested private page ${destination.path} after logging out`, async ({
        page,
      }) => {
        await logOut(page)

        await page.goto(destination.path)

        await signInAndExpectPage(page, destination)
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
