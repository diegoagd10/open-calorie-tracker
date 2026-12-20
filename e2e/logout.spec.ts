import { expect, test } from '@playwright/test'
import {
  GENERIC_ERROR_MESSAGE,
  REQUEST_FAILURES,
  SEED_USER,
  holdPosts,
  homeTitle,
  logIn,
  logOut,
  logOutButton,
  loginForm,
  openSettings,
  postsFrom,
  routePosts,
  settingsTitle,
} from './auth'

test.describe('logout', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
    await openSettings(page)
  })

  test('deletes the session cookie and shows the login form', async ({ page, context }) => {
    await logOut(page)

    expect(await context.cookies()).toEqual([])
    await expect(loginForm(page).form).toBeVisible()
  })

  for (const path of ['/', '/settings']) {
    test(`sends ${path} to the login page afterwards`, async ({ page }) => {
      await logOut(page)

      await page.goto(path)

      await expect(page).toHaveURL('/login')
    })
  }

  test('ends the session, so its old cookie no longer opens the home page', async ({
    page,
    context,
  }) => {
    const session = await context.cookies()
    await logOut(page)

    await context.addCookies(session)
    await page.goto('/')

    await expect(page).toHaveURL('/login')
    await expect(homeTitle(page)).toHaveCount(0)
  })

  test('does not bring Settings or the home page back with the Back button', async ({ page }) => {
    await logOut(page)

    await page.goBack()

    await expect(page).toHaveURL('/login')
    await expect(settingsTitle(page)).toHaveCount(0)
    await expect(homeTitle(page)).toHaveCount(0)
  })

  test('lets the user log in again', async ({ page }) => {
    await logOut(page)
    const form = loginForm(page)

    await form.username.fill(SEED_USER.username)
    await form.password.fill(SEED_USER.password)
    await form.submit.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
  })

  test('disables Log out while logging out, so a double click sends one request', async ({
    page,
  }) => {
    const posts = postsFrom(page)
    const release = await holdPosts(page)
    const button = logOutButton(page)

    await button.dblclick()

    await expect(button).toBeDisabled()
    release()
    await expect(page).toHaveURL('/login')
    expect(posts).toHaveLength(1)
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`stays on Settings with an error when the logout request ${name}`, async ({
      page,
      context,
    }) => {
      await routePosts(page, fail)
      const button = logOutButton(page)

      await button.click()

      await expect(page.getByRole('alert').filter({ hasText: GENERIC_ERROR_MESSAGE })).toHaveCount(
        1,
      )
      await expect(page).toHaveURL('/settings')
      await expect(settingsTitle(page)).toBeVisible()
      await expect(button).toBeEnabled()
      expect(await context.cookies()).toHaveLength(1)
    })
  }
})
