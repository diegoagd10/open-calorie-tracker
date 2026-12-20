import {
  REQUEST_FAILURES,
  SIGN_IN_FAILED_MESSAGE,
  expect,
  expectNoSession,
  expectSessionCookie,
  forgePasskeyResponses,
  homeTitle,
  logOutButton,
  loginPage,
  routePosts,
  test,
} from './auth'

test.describe('login', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login')
  })

  test('offers only Sign in with passkey: no username or password fields', async ({ page }) => {
    await expect(loginPage(page).signIn).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await expect(page.locator('input[type="password"]')).toHaveCount(0)
  })

  test('does not show the Log out button', async ({ page }) => {
    await expect(logOutButton(page)).toHaveCount(0)
  })

  test('signs in with the passkey and opens the home page', async ({ page }) => {
    await loginPage(page).signIn.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
  })

  test('keeps the session in an HTTP-only, secure, same-site cookie that lasts 30 days', async ({
    page,
    context,
  }) => {
    const signedInAt = Date.now() / 1000

    await loginPage(page).signIn.click()
    await expect(page).toHaveURL('/')

    await expectSessionCookie(context, signedInAt)
  })

  test('rejects a forged passkey response without creating a session', async ({
    page,
    context,
  }) => {
    await forgePasskeyResponses(page)

    await loginPage(page).signIn.click()

    await expect(loginPage(page).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)
    await expect(page).toHaveURL('/login')
    await expectNoSession(context)
    await page.goto('/')
    await expect(page).toHaveURL('/login')
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`shows an error when the sign-in request ${name}`, async ({ page, context }) => {
      await routePosts(page, fail)

      await loginPage(page).signIn.click()

      await expect(loginPage(page).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)
      await expect(page).toHaveURL('/login')
      await expectNoSession(context)
    })
  }

  test.describe('in a browser without the passkey', () => {
    test.use({ storedPasskey: false })

    test('cannot sign in', async ({ page, context }) => {
      await loginPage(page).signIn.click()

      await expect(loginPage(page).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)
      await expect(page).toHaveURL('/login')
      await expectNoSession(context)
      await page.goto('/')
      await expect(page).toHaveURL('/login')
    })
  })
})
