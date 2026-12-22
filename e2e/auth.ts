import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type BrowserContext,
  type Locator,
  type Page,
  type Route,
  test as base,
  expect,
} from '@playwright/test'

const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60

export const SIGN_IN_FAILED_MESSAGE = 'We couldn’t sign you in with a passkey. Please try again.'
export const REGISTRATION_FAILED_MESSAGE = 'We couldn’t create your passkey. Please try again.'
export const LOG_OUT_FAILED_MESSAGE = 'Something went wrong. Please try again later.'

export const PROTECTED_PAGES = [
  { path: '/', title: 'Hello, world!' },
  { path: '/settings', title: 'Settings' },
]
export const PROTECTED_PATHS = PROTECTED_PAGES.map(({ path }) => path)

type Credential = {
  credentialId: string
  isResidentCredential: boolean
  rpId?: string
  privateKey: string
  userHandle?: string
  signCount: number
}

type Authenticator = {
  savePasskey: () => Promise<void>
}

export const test = base.extend<{ storedPasskey: boolean; authenticator: Authenticator }>({
  storedPasskey: [true, { option: true }],
  authenticator: [
    async ({ page, storedPasskey }, use, testInfo) => {
      const file = join(testInfo.project.outputDir, 'passkey.json')
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('WebAuthn.enable')
      const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
        options: {
          protocol: 'ctap2',
          transport: 'internal',
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      })
      const credentials = async () =>
        (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials as Credential[]
      const save = async (credential: Credential) => writeFile(file, JSON.stringify(credential))

      let stored: Credential | undefined
      if (storedPasskey) {
        stored = JSON.parse(await readFile(file, 'utf8')) as Credential
        await cdp.send('WebAuthn.addCredential', { authenticatorId, credential: stored })
      }

      await use({
        savePasskey: async () => {
          const created = await credentials()
          expect(created).toHaveLength(1)
          await save(created[0])
        },
      })

      if (stored !== undefined) {
        const { credentialId } = stored
        const used = (await credentials()).find((item) => item.credentialId === credentialId)
        if (used !== undefined) await save(used)
      }
    },
    { auto: true },
  ],
})

export { expect }

export const registrationPage = (page: Page) => ({
  create: page.getByRole('button', { name: 'Create account with passkey' }),
  alert: page.getByRole('main').getByRole('alert'),
})

export const loginPage = (page: Page) => ({
  signIn: page.getByRole('button', { name: 'Sign in with passkey' }),
  alert: page.getByRole('main').getByRole('alert'),
})

export const header = (page: Page): { logo: Locator; settings: Locator } => {
  const banner = page.getByRole('banner')
  return {
    logo: banner.getByRole('link', { name: 'Open Calorie Tracker' }),
    settings: banner.getByRole('link', { name: 'Settings' }),
  }
}

export const logOutButton = (page: Page) => page.getByRole('button', { name: 'Log out' })

export const homeTitle = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Hello, world!' })

export const settingsTitle = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Settings' })

export const logIn = async (page: Page) => {
  await page.goto('/login')
  await loginPage(page).signIn.click()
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

const forgedClientData = (encoded: string) => {
  const clientData = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >
  clientData.challenge = Buffer.from('a challenge the server never issued').toString('base64url')
  return Buffer.from(JSON.stringify(clientData)).toString('base64url')
}

const forge = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(forge)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === 'clientDataJSON' && typeof item === 'string' ? forgedClientData(item) : forge(item),
    ]),
  )
}

export const forgePasskeyResponses = (page: Page) =>
  routePosts(page, async (route) => {
    const body = route.request().postData()
    if (body === null || !body.includes('clientDataJSON')) return route.continue()
    await route.continue({ postData: JSON.stringify(forge(JSON.parse(body))) })
  })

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

const lastsMoreThanADay = (expires: number) => expires > Date.now() / 1000 + 24 * 60 * 60

export const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter((cookie) => lastsMoreThanADay(cookie.expires))

export const expectSessionCookie = async (context: BrowserContext, since: number) => {
  const cookies = await sessionCookies(context)
  expect(cookies).toHaveLength(1)
  const [session] = cookies
  expect(session.httpOnly).toBe(true)
  expect(session.secure).toBe(true)
  expect(session.sameSite).toBe('Strict')
  expect(session.path).toBe('/')
  expect(session.expires).toBeCloseTo(since + SESSION_LIFETIME_SECONDS, -1)
}

export const expectNoSession = async (context: BrowserContext) => {
  expect(await sessionCookies(context)).toEqual([])
}

export const tamperSession = async (context: BrowserContext, value: string) => {
  const cookies = await sessionCookies(context)
  expect(cookies).toHaveLength(1)
  await context.addCookies(cookies.map((cookie) => ({ ...cookie, value })))
}
