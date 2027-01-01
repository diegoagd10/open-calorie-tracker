import { randomInt } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type BrowserContext,
  type Cookie,
  type Disposable,
  type Locator,
  type Page,
  type Route,
  test as base,
  expect,
} from '@playwright/test'

import type { AuthFixtures } from './authenticator.model'
import type { PrivatePage, RegistrationPage, LoginPage, Header } from './pages.model'
import { ClientData } from './client-data.model'
import { PasskeyRequest } from './passkey-request.model'
import { Credential } from './credential.model'

const DEVICE_DAY_COOKIE = 'today'
const SESSION_LIFETIME_SECONDS = 30 * 24 * 60 * 60

export const SIGN_IN_FAILED_MESSAGE = 'We couldn’t sign you in with a passkey. Please try again.'
export const REGISTRATION_FAILED_MESSAGE = 'We couldn’t create your passkey. Please try again.'
export const LOG_OUT_FAILED_MESSAGE = 'Something went wrong. Please try again later.'

export const PROTECTED_PAGES: PrivatePage[] = [
  { path: '/', title: 'Daily Log' },
  { path: '/settings', title: 'Settings' },
]
export const PROTECTED_PATHS = PROTECTED_PAGES.map(({ path }) => path)

export const test = base.extend<AuthFixtures>({
  storedPasskey: [true, { option: true }],
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) => {
    const address = Array.from({ length: 3 }, () => randomInt(256)).join('.')
    await use({ ...extraHTTPHeaders, 'x-forwarded-for': `10.${address}` })
  },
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
      const credentials = async (): Promise<Credential[]> =>
        (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials
      const save = async (credential: Credential): Promise<void> =>
        writeFile(file, JSON.stringify(credential))

      let stored: Credential | undefined
      if (storedPasskey) {
        stored = Credential.parse(JSON.parse(await readFile(file, 'utf8')))
        await cdp.send('WebAuthn.addCredential', { authenticatorId, credential: stored })
      }

      await use({
        savePasskey: async () => {
          const created = await credentials()
          expect(created).toHaveLength(1)
          const [credential] = created
          if (!credential) throw new Error('Missing test credential')
          await save(credential)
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

export const registrationPage = (page: Page): RegistrationPage => ({
  create: page.getByRole('button', { name: 'Create account with passkey' }),
  alert: page.getByRole('main').getByRole('alert'),
})

export const loginPage = (page: Page): LoginPage => ({
  signIn: page.getByRole('button', { name: 'Sign in with passkey' }),
  alert: page.getByRole('main').getByRole('alert'),
})

export const header = (page: Page): Header => {
  const banner = page.getByRole('banner')
  return {
    logo: banner.getByRole('link', { name: 'Open Calorie Tracker' }),
    settings: banner.getByRole('link', { name: 'Settings' }),
  }
}

export const logOutButton = (page: Page): Locator => page.getByRole('button', { name: 'Log out' })

export const homeTitle = (page: Page): Locator =>
  page.getByRole('heading', { level: 1, name: 'Daily Log' })

export const settingsTitle = (page: Page): Locator =>
  page.getByRole('heading', { level: 1, name: 'Settings' })

export const expectHomePage = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL('/')
  await expect(homeTitle(page)).toBeVisible()
}

export const logIn = async (page: Page): Promise<void> => {
  await page.goto('/login')
  await loginPage(page).signIn.click()
  await expectHomePage(page)
}

let sharedSession: Cookie[] = []

export const useSharedSession = async (page: Page): Promise<void> => {
  await page.context().addCookies(sharedSession)
  await page.goto('/')
  if (new URL(page.url()).pathname === '/') return expect(homeTitle(page)).toBeVisible()
  await logIn(page)
  const cookies = await page.context().cookies()
  sharedSession = cookies.filter(({ name }) => name.endsWith('session_token'))
}

export const openSettings = async (page: Page): Promise<void> => {
  await header(page).settings.click()
  await expect(page).toHaveURL('/settings')
  await expect(settingsTitle(page)).toBeVisible()
}

export const openPasskeys = async (page: Page): Promise<void> => {
  await openSettings(page)
  await page.getByRole('link', { name: /^Passkeys/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Passkeys' })).toBeVisible()
}

export const logOut = async (page: Page): Promise<void> => {
  await logOutButton(page).click()
  await expect(page).toHaveURL('/login')
}

export const postsFrom = (page: Page): string[] => {
  const posts: string[] = []
  page.on('request', (request) => {
    const { origin } = new URL(page.url())
    if (request.method() === 'POST' && request.url().startsWith(`${origin}/`)) {
      posts.push(request.url())
    }
  })
  return posts
}

export const routePosts = (
  page: Page,
  handle: (route: Route) => Promise<void>,
): Promise<Disposable> =>
  page.route('**/*', (route) =>
    route.request().method() === 'POST' ? handle(route) : route.fallback(),
  )

export const REQUEST_FAILURES: [string, (route: Route) => Promise<void>][] = [
  ['answers 500', (route) => route.fulfill({ status: 500 })],
  ['fails with a network error', (route) => route.abort()],
]

const forgedClientData = (encoded: string): string => {
  const clientData = ClientData.parse(
    JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')),
  )
  clientData.challenge = Buffer.from('a challenge the server never issued').toString('base64url')
  return Buffer.from(JSON.stringify(clientData)).toString('base64url')
}

export const forgePasskeyResponses = (page: Page): Promise<Disposable> =>
  routePosts(page, async (route) => {
    const body = route.request().postData()
    if (body === null || !body.includes('clientDataJSON')) return route.continue()
    const request = PasskeyRequest.parse(JSON.parse(body))
    const data = request.response.response
    data.clientDataJSON = forgedClientData(data.clientDataJSON)
    await route.continue({ postData: JSON.stringify(request) })
  })

export const holdPosts = async (page: Page): Promise<() => void> => {
  let release = (): void => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await routePosts(page, async (route) => {
    await released
    await route.continue()
  })
  return release
}

const lastsMoreThanADay = (expires: number): boolean => expires > Date.now() / 1000 + 24 * 60 * 60

export const sessionCookies = async (context: BrowserContext): Promise<Cookie[]> =>
  (await context.cookies()).filter(
    ({ name, expires }) => name !== DEVICE_DAY_COOKIE && lastsMoreThanADay(expires),
  )

export const expectSessionCookie = async (
  context: BrowserContext,
  since: number,
): Promise<void> => {
  const cookies = await sessionCookies(context)
  expect(cookies).toHaveLength(1)
  const [session] = cookies
  if (!session) throw new Error('Missing session cookie')
  expect(session.httpOnly).toBe(true)
  expect(session.secure).toBe(true)
  expect(session.sameSite).toBe('Strict')
  expect(session.path).toBe('/')
  expect(session.expires).toBeCloseTo(since + SESSION_LIFETIME_SECONDS, -1)
}

export const expectNoSession = async (context: BrowserContext): Promise<void> => {
  expect(await sessionCookies(context)).toEqual([])
}

export const tamperSession = async (context: BrowserContext, value: string): Promise<void> => {
  const cookies = await sessionCookies(context)
  expect(cookies).toHaveLength(1)
  await context.addCookies(cookies.map((cookie) => ({ ...cookie, value })))
}
