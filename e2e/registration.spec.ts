import { expect, test } from '@playwright/test'
import {
  GENERIC_ERROR_MESSAGE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MISMATCH_MESSAGE,
  REQUEST_FAILURES,
  SEED_USER,
  USERNAME_MAX_LENGTH,
  expectSessionCookie,
  homeTitle,
  logOutButton,
  postsFrom,
  registrationForm,
  routePosts,
} from './auth'

test.describe('registration on an empty database', () => {
  for (const path of ['/', '/login', '/settings']) {
    test(`sends ${path} to the registration page`, async ({ page }) => {
      await page.goto(path)

      await expect(page).toHaveURL('/register')
      await expect(registrationForm(page).form).toBeVisible()
    })
  }

  test.describe('the form', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/register')
    })

    test('shows the username, password and password confirmation fields', async ({ page }) => {
      const form = registrationForm(page)

      await expect(form.username).toHaveAttribute('type', 'text')
      await expect(form.password).toHaveAttribute('type', 'password')
      await expect(form.confirmPassword).toHaveAttribute('type', 'password')
      await expect(form.submit).toBeVisible()
      await expect(logOutButton(page)).toHaveCount(0)
    })

    test('enables Create account only once all three fields are filled in', async ({ page }) => {
      const form = registrationForm(page)
      await expect(form.submit).toBeDisabled()

      await form.username.fill(SEED_USER.username)
      await form.password.fill(SEED_USER.password)
      await expect(form.submit).toBeDisabled()

      await form.confirmPassword.fill(SEED_USER.password)
      await expect(form.submit).toBeEnabled()
    })

    test('rejects passwords that do not match without sending anything', async ({ page }) => {
      const form = registrationForm(page)
      const posts = postsFrom(page)
      await form.username.fill(SEED_USER.username)
      await form.password.fill(SEED_USER.password)
      await form.confirmPassword.fill(`${SEED_USER.password}-typo`)

      await form.submit.click()

      await expect(form.form.getByText(PASSWORD_MISMATCH_MESSAGE)).toBeVisible()
      expect(posts).toEqual([])
    })

    test(`rejects a password shorter than ${PASSWORD_MIN_LENGTH} characters without sending anything`, async ({
      page,
    }) => {
      const form = registrationForm(page)
      const posts = postsFrom(page)
      const short = 'a'.repeat(PASSWORD_MIN_LENGTH - 1)
      await form.username.fill(SEED_USER.username)
      await form.password.fill(short)
      await form.confirmPassword.fill(short)

      await form.submit.click()

      await expect(
        form.form.getByText(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`),
      ).toBeVisible()
      expect(posts).toEqual([])
    })

    test('drops anything but letters and numbers typed into the username', async ({ page }) => {
      const { username } = registrationForm(page)

      await username.pressSequentially('Ana_1 é-ñ!2')

      await expect(username).toHaveValue('Ana12')
    })

    for (const [name, maxLength] of [
      ['username', USERNAME_MAX_LENGTH],
      ['password', PASSWORD_MAX_LENGTH],
    ] as const) {
      test(`cuts text pasted into the ${name} to ${maxLength} characters`, async ({ page }) => {
        const field = registrationForm(page)[name]
        await field.focus()

        await page.keyboard.insertText('a'.repeat(maxLength) + 'b'.repeat(10))

        await expect(field).toHaveValue('a'.repeat(maxLength))
      })
    }

    for (const [name, fail] of REQUEST_FAILURES) {
      test(`shows a generic error when the registration request ${name}`, async ({
        page,
        context,
      }) => {
        await routePosts(page, fail)
        const form = registrationForm(page)
        await form.username.fill(SEED_USER.username)
        await form.password.fill(SEED_USER.password)
        await form.confirmPassword.fill(SEED_USER.password)

        await form.submit.click()

        await expect(form.alert).toHaveText(GENERIC_ERROR_MESSAGE)
        await expect(page).toHaveURL('/register')
        expect(await context.cookies()).toEqual([])
      })
    }
  })

  test('creates the account of the user the other specs log in with and opens the home page', async ({
    page,
    context,
  }) => {
    await page.goto('/register')
    const form = registrationForm(page)
    await form.username.fill(SEED_USER.username)
    await form.password.fill(SEED_USER.password)
    await form.confirmPassword.fill(SEED_USER.password)
    const registeredAt = Date.now() / 1000

    await form.submit.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
    await expectSessionCookie(page, context, registeredAt)
  })
})
