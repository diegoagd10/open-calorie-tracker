import { expect, test } from '@playwright/test'
import {
  GENERIC_ERROR_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  LOCKED_MESSAGE,
  MAX_FAILED_ATTEMPTS,
  PASSWORD_MAX_LENGTH,
  SEED_USER,
  SESSION_LIFETIME_SECONDS,
  USERNAME_MAX_LENGTH,
  homeTitle,
  loginForm,
  REQUEST_FAILURES,
  postsFrom,
  routePosts,
} from './auth'

test.describe('login', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login')
  })

  test('shows a username field, a password field and a Log in button', async ({ page }) => {
    const form = loginForm(page)

    await expect(form.username).toHaveAttribute('type', 'text')
    await expect(form.password).toHaveAttribute('type', 'password')
    await expect(form.submit).toBeVisible()
  })

  test('does not show the Log out button', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0)
  })

  test('enables Log in only once both fields are filled in', async ({ page }) => {
    const form = loginForm(page)
    await expect(form.submit).toBeDisabled()

    await form.username.fill(SEED_USER.username)
    await expect(form.submit).toBeDisabled()

    await form.password.fill(SEED_USER.password)
    await expect(form.submit).toBeEnabled()
  })

  for (const [name, username, password] of [
    ['an empty username', '', SEED_USER.password],
    ['an empty password', SEED_USER.username, ''],
  ]) {
    test(`sends nothing when Enter is pressed with ${name}`, async ({ page }) => {
      const form = loginForm(page)
      const posts = postsFrom(page)
      await form.username.fill(username)
      await form.password.fill(password)

      await form.password.press('Enter')

      await expect(form.submit).toBeDisabled()
      await expect(page).toHaveURL('/login')
      expect(posts).toEqual([])
    })
  }

  test('drops anything but letters and numbers typed into the username', async ({ page }) => {
    const { username } = loginForm(page)

    await username.pressSequentially('Ana_1 é-ñ!2')

    await expect(username).toHaveValue('Ana12')
  })

  test('drops anything but letters and numbers pasted into the username', async ({ page }) => {
    const { username } = loginForm(page)
    await username.focus()

    await page.keyboard.insertText('josé.peña')

    await expect(username).toHaveValue('jospea')
  })

  for (const [name, maxLength] of [
    ['username', USERNAME_MAX_LENGTH],
    ['password', PASSWORD_MAX_LENGTH],
  ] as const) {
    test(`stops typing in the ${name} at ${maxLength} characters`, async ({ page }) => {
      const field = loginForm(page)[name]
      await field.focus()
      await page.keyboard.insertText('a'.repeat(maxLength))

      await field.press('b')

      await expect(field).toHaveValue('a'.repeat(maxLength))
    })

    test(`cuts text pasted into the ${name} to ${maxLength} characters`, async ({ page }) => {
      const field = loginForm(page)[name]
      await field.focus()

      await page.keyboard.insertText('a'.repeat(maxLength) + 'b'.repeat(10))

      await expect(field).toHaveValue('a'.repeat(maxLength))
    })
  }

  test('logs in with the right password and opens the Food Log', async ({ page }) => {
    const form = loginForm(page)
    await form.username.fill(SEED_USER.username)
    await form.password.fill(SEED_USER.password)

    await form.submit.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
  })

  test('keeps the session in one HTTP-only, secure, same-site cookie that lasts 30 days', async ({
    page,
    context,
  }) => {
    const form = loginForm(page)
    await form.username.fill(SEED_USER.username)
    await form.password.fill(SEED_USER.password)
    const loggedInAt = Date.now() / 1000

    await form.submit.click()
    await expect(page).toHaveURL('/')

    const cookies = await context.cookies()
    expect(cookies).toHaveLength(1)
    const [session] = cookies
    expect(session.httpOnly).toBe(true)
    expect(session.secure).toBe(true)
    expect(session.sameSite).toBe('Strict')
    expect(session.path).toBe('/')
    expect(session.expires).toBeCloseTo(loggedInAt + SESSION_LIFETIME_SECONDS, -1)
    expect(await page.evaluate(() => document.cookie)).toBe('')
  })

  test('shows an error, stays on the login page and sets no cookie with a wrong password', async ({
    page,
    context,
  }) => {
    const form = loginForm(page)
    await form.username.fill(SEED_USER.username)
    await form.password.fill('wrong-password')

    await form.submit.click()

    await expect(form.alert).toHaveText(INVALID_CREDENTIALS_MESSAGE)
    await expect(page).toHaveURL('/login')
    expect(await context.cookies()).toEqual([])
  })

  test(`locks the account after ${MAX_FAILED_ATTEMPTS} wrong passwords`, async ({
    page,
    context,
  }) => {
    const form = loginForm(page)
    await form.username.fill(`locked${Date.now()}`)
    await form.password.fill('wrong-password')

    for (let attempt = 1; attempt <= MAX_FAILED_ATTEMPTS; attempt++) {
      await Promise.all([
        page.waitForResponse((response) => response.request().method() === 'POST'),
        form.submit.click(),
      ])
      await expect(form.submit).toBeEnabled()
    }

    await expect(form.alert).toHaveText(LOCKED_MESSAGE)
    expect(await context.cookies()).toEqual([])
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`shows a generic error when the login request ${name}`, async ({ page, context }) => {
      await routePosts(page, fail)
      const form = loginForm(page)
      await form.username.fill(SEED_USER.username)
      await form.password.fill(SEED_USER.password)

      await form.submit.click()

      await expect(form.alert).toHaveText(GENERIC_ERROR_MESSAGE)
      await expect(page).toHaveURL('/login')
      expect(await context.cookies()).toEqual([])
    })
  }
})
