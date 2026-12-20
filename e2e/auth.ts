import { type BrowserContext, type Page, type Route, expect } from '@playwright/test'

export const SEED_USER = { username: 'ana', password: 'correct-horse-battery-staple' }

export const USERNAME_MAX_LENGTH = 32
export const PASSWORD_MAX_LENGTH = 128
export const PASSWORD_MIN_LENGTH = 8
export const MAX_FAILED_ATTEMPTS = 5
export const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60

export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again later.'
export const INVALID_CREDENTIALS_MESSAGE = 'Invalid username or password'
export const PASSWORD_MISMATCH_MESSAGE = 'Passwords do not match'
export const LOCKED_MESSAGE =
  'Your account has been locked after too many failed login attempts. Please try again later.'

export const loginForm = (page: Page) => {
  const form = page.getByRole('form', { name: 'Log in' })
  return {
    form,
    username: form.getByLabel('Username'),
    password: form.getByLabel('Password'),
    submit: form.getByRole('button', { name: 'Log in' }),
    alert: form.getByRole('alert'),
  }
}

export const registrationForm = (page: Page) => {
  const form = page.getByRole('form', { name: 'Create account' })
  return {
    form,
    username: form.getByLabel('Username'),
    password: form.getByLabel('Password', { exact: true }),
    confirmPassword: form.getByLabel('Confirm password'),
    submit: form.getByRole('button', { name: 'Create account' }),
    alert: form.getByRole('alert'),
  }
}

export const header = (page: Page) => {
  const banner = page.getByRole('banner')
  return {
    banner,
    logo: banner.getByRole('link', { name: 'Open Calorie Tracker' }),
    settings: banner.getByRole('link', { name: 'Settings' }),
  }
}

export const logOutButton = (page: Page) => page.getByRole('button', { name: 'Log out' })

export const homeTitle = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Hello, world!' })

export const settingsTitle = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Settings' })

export const logIn = async (page: Page, { username, password } = SEED_USER) => {
  await page.goto('/login')
  const form = loginForm(page)
  await form.username.fill(username)
  await form.password.fill(password)
  await form.submit.click()
  await expect(page).toHaveURL('/')
  await expect(homeTitle(page)).toBeVisible()
}

export const openSettings = async (page: Page) => {
  await header(page).settings.click()
  await expect(page).toHaveURL('/settings')
  await expect(settingsTitle(page)).toBeVisible()
}

export const logOut = async (page: Page) => {
  await logOutButton(page).click()
  await expect(page).toHaveURL('/login')
}

export const postsFrom = (page: Page) => {
  const posts: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') posts.push(request.url())
  })
  return posts
}

export const routePosts = (page: Page, handle: (route: Route) => Promise<void>) =>
  page.route('**/*', (route) =>
    route.request().method() === 'POST' ? handle(route) : route.fallback(),
  )

export const REQUEST_FAILURES: [string, (route: Route) => Promise<void>][] = [
  ['answers 500', (route) => route.fulfill({ status: 500 })],
  ['fails with a network error', (route) => route.abort()],
]

export const holdPosts = async (page: Page) => {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await routePosts(page, async (route) => {
    await released
    await route.continue()
  })
  return release
}

export const tamperSession = async (context: BrowserContext, value: string) => {
  const cookies = await context.cookies()
  expect(cookies).toHaveLength(1)
  await context.clearCookies()
  await context.addCookies([{ ...cookies[0], value }])
}

export const expectSessionCookie = async (page: Page, context: BrowserContext, since: number) => {
  const cookies = await context.cookies()
  expect(cookies).toHaveLength(1)
  const [session] = cookies
  expect(session.httpOnly).toBe(true)
  expect(session.secure).toBe(true)
  expect(session.sameSite).toBe('Strict')
  expect(session.path).toBe('/')
  expect(session.expires).toBeCloseTo(since + SESSION_LIFETIME_SECONDS, -1)
  expect(await page.evaluate(() => document.cookie)).toBe('')
}
