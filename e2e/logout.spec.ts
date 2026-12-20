import { expect, test } from '@playwright/test'
import {
  GENERIC_ERROR_MESSAGE,
  SEED_USER,
  header,
  holdPosts,
  homeTitle,
  logIn,
  logOut,
  loginForm,
  REQUEST_FAILURES,
  postsFrom,
  routePosts,
} from './auth'

test.describe('logout', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
  })

  test('deletes the session cookie and shows the login form', async ({ page, context }) => {
    await logOut(page)

    expect(await context.cookies()).toEqual([])
    await expect(loginForm(page).form).toBeVisible()
  })

  test('sends / to the login page afterwards', async ({ page }) => {
    await logOut(page)

    await page.goto('/')

    await expect(page).toHaveURL('/login')
  })

  test('ends the session, so its old cookie no longer opens the Food Log', async ({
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

  test('does not bring the Food Log back with the Back button', async ({ page }) => {
    await logOut(page)

    await page.goBack()

    await expect(page).toHaveURL('/login')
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
    const { logOut: button } = header(page)

    await button.dblclick()

    await expect(button).toBeDisabled()
    release()
    await expect(page).toHaveURL('/login')
    expect(posts).toHaveLength(1)
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`stays on the Food Log with an error when the logout request ${name}`, async ({
      page,
      context,
    }) => {
      await routePosts(page, fail)
      const { logOut: button } = header(page)

      await button.click()

      await expect(page.getByRole('alert').filter({ hasText: GENERIC_ERROR_MESSAGE })).toHaveCount(
        1,
      )
      await expect(page).toHaveURL('/')
      await expect(homeTitle(page)).toBeVisible()
      await expect(button).toBeEnabled()
      expect(await context.cookies()).toHaveLength(1)
    })
  }
})
