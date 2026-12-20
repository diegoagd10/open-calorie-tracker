import {
  REGISTRATION_FAILED_MESSAGE,
  REQUEST_FAILURES,
  expect,
  expectNoSession,
  expectSessionCookie,
  forgePasskeyResponses,
  homeTitle,
  logOutButton,
  registrationPage,
  routePosts,
  test,
} from './auth'

test.use({ storedPasskey: false })

test.describe('registration on an empty database', () => {
  for (const path of ['/', '/login', '/settings']) {
    test(`sends ${path} to the registration page`, async ({ page }) => {
      await page.goto(path)

      await expect(page).toHaveURL('/register')
      await expect(registrationPage(page).create).toBeVisible()
    })
  }

  test('offers only a passkey: no username or password fields and no Log out', async ({ page }) => {
    await page.goto('/register')

    await expect(registrationPage(page).create).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await expect(page.locator('input[type="password"]')).toHaveCount(0)
    await expect(logOutButton(page)).toHaveCount(0)
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`shows an error and creates no account when the registration request ${name}`, async ({
      page,
      context,
    }) => {
      await page.goto('/register')
      await routePosts(page, fail)

      await registrationPage(page).create.click()

      await expect(registrationPage(page).alert).toHaveText(REGISTRATION_FAILED_MESSAGE)
      await expect(page).toHaveURL('/register')
      await expectNoSession(context)
      await page.goto('/')
      await expect(page).toHaveURL('/register')
    })
  }

  test('rejects a forged passkey response without creating an account or a session', async ({
    page,
    context,
  }) => {
    await page.goto('/register')
    await forgePasskeyResponses(page)

    await registrationPage(page).create.click()

    await expect(registrationPage(page).alert).toHaveText(REGISTRATION_FAILED_MESSAGE)
    await expect(page).toHaveURL('/register')
    await expectNoSession(context)
    await page.goto('/')
    await expect(page).toHaveURL('/register')
  })

  test('creates the only account with a passkey, which the other specs sign in with, and opens the home page', async ({
    page,
    context,
    authenticator,
  }) => {
    await page.goto('/register')
    const registeredAt = Date.now() / 1000

    await registrationPage(page).create.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
    await expectSessionCookie(context, registeredAt)
    await authenticator.savePasskey()
  })
})
