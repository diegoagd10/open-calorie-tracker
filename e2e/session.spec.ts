import { expect, test } from '@playwright/test'
import { homeTitle, logIn, loginForm, tamperSession } from './auth'

test.describe('session', () => {
  test.describe('without a session', () => {
    for (const path of ['/', '/settings', '/register']) {
      test(`sends ${path} to the login page, never to registration`, async ({ page }) => {
        await page.goto(path)

        await expect(page).toHaveURL('/login')
        await expect(loginForm(page).form).toBeVisible()
      })
    }

    test('shows the login form at /login', async ({ page }) => {
      await page.goto('/login')

      await expect(page).toHaveURL('/login')
      await expect(loginForm(page).form).toBeVisible()
    })
  })

  test.describe('with a session', () => {
    test.beforeEach(async ({ page }) => {
      await logIn(page)
    })

    test('keeps the user on the home page after a reload', async ({ page }) => {
      await page.reload()

      await expect(page).toHaveURL('/')
      await expect(homeTitle(page)).toBeVisible()
    })

    test('opens the home page in a new tab without logging in again', async ({ context }) => {
      const tab = await context.newPage()

      await tab.goto('/')

      await expect(tab).toHaveURL('/')
      await expect(homeTitle(tab)).toBeVisible()
    })

    for (const path of ['/login', '/register']) {
      test(`sends ${path} straight to the home page`, async ({ page }) => {
        await page.goto(path)

        await expect(page).toHaveURL('/')
        await expect(homeTitle(page)).toBeVisible()
      })
    }

    for (const path of ['/', '/settings']) {
      test(`sends ${path} to the login page when the session cookie is not a real session`, async ({
        page,
        context,
      }) => {
        await tamperSession(context, 'not-a-session')

        await page.goto(path)

        await expect(page).toHaveURL('/login')
        await expect(loginForm(page).form).toBeVisible()
      })
    }

    test('shows the login form at /login when the session cookie is not a real session', async ({
      page,
      context,
    }) => {
      await tamperSession(context, 'not-a-session')

      await page.goto('/login')

      await expect(page).toHaveURL('/login')
      await expect(loginForm(page).form).toBeVisible()
    })
  })
})
