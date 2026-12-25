import type { Locator, Page, TestInfo } from '@playwright/test'
import {
  LOG_OUT_FAILED_MESSAGE,
  REGISTRATION_FAILED_MESSAGE,
  REQUEST_FAILURES,
  SIGN_IN_FAILED_MESSAGE,
  expect,
  expectNoSession,
  header,
  homeTitle,
  logIn,
  logOut,
  loginPage,
  openPasskeys,
  registrationPage,
  routePosts,
  test,
} from './auth'
import { startSeparateApp } from './separate-app'
import type { SeparateApp } from './separate-app.model'
import { typeWater } from './water'

const NEW_ADDRESS = 'http://calories.localhost:3203'
const CODE_REFUSED_MESSAGE = 'That code doesn’t work. Create a new one in Settings.'
const PASSKEY_EXISTS_MESSAGE = 'This device already has a passkey for this address.'

const glassOfWater = (page: Page): Locator => page.getByText('8 of 64 fl oz', { exact: true })
const createPasskey = (page: Page): Locator => page.getByRole('button', { name: 'Create passkey' })
const dialogAlert = (page: Page): Locator => page.getByRole('dialog').getByRole('alert')

const createCode = async (page: Page): Promise<string> => {
  await header(page).settings.click()
  await page.getByRole('link', { name: /^Passkeys/ }).click()
  await page.getByRole('button', { name: 'Create entry code' }).click()
  return page.getByText(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/).innerText()
}

const enterCode = async (page: Page, code: string): Promise<void> => {
  await page.getByRole('button', { name: 'Use an entry code' }).click()
  await page.getByRole('textbox', { name: 'Entry code' }).fill(code)
  await page.getByRole('button', { name: 'Continue' }).click()
}

const enterCodeAtNewAddress = async (page: Page, testInfo: TestInfo): Promise<SeparateApp> => {
  const file = testInfo.outputPath('app.sqlite')
  let code: string
  {
    await using oldAddress = await startSeparateApp(file)
    await page.goto(`${oldAddress.url}/register`)
    await registrationPage(page).create.click()
    await expect(homeTitle(page)).toBeVisible()
    await typeWater(page, '8 oz')
    await expect(glassOfWater(page)).toBeVisible()
    code = await createCode(page)
  }
  const newAddress = await startSeparateApp(file, NEW_ADDRESS)
  await page.goto(NEW_ADDRESS)
  await expect(page).toHaveURL(`${NEW_ADDRESS}/login`)
  await loginPage(page).signIn.click()
  await expect(loginPage(page).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)
  await enterCode(page, code)
  return newAddress
}

const enterCodeAfter = async (
  page: Page,
  testInfo: TestInfo,
  minutes: number,
): Promise<SeparateApp> => {
  const file = testInfo.outputPath('app.sqlite')
  let code: string
  {
    await using app = await startSeparateApp(file)
    await page.goto(`${app.url}/register`)
    await registrationPage(page).create.click()
    await expect(homeTitle(page)).toBeVisible()
    code = await createCode(page)
  }
  await page.context().clearCookies()
  const later = await startSeparateApp(file, '', '', minutes)
  await page.goto(`${later.url}/login`)
  await enterCode(page, code)
  return later
}

const expectPasskeyToSignIn = async (page: Page): Promise<void> => {
  await page.goto(`${NEW_ADDRESS}/settings`)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(`${NEW_ADDRESS}/login`)
  await loginPage(page).signIn.click()
  await expect(page).toHaveURL(`${NEW_ADDRESS}/`)
  await expect(glassOfWater(page)).toBeVisible()
}

test.describe('entry code', () => {
  test.describe('at a new address, where the old passkey does not work', () => {
    test.use({ storedPasskey: false })

    test('opens the same account and creates a passkey that signs in there', async ({
      page,
    }, testInfo) => {
      await using _app = await enterCodeAtNewAddress(page, testInfo)

      await createPasskey(page).click()

      await expect(page).toHaveURL(`${NEW_ADDRESS}/`)
      await expect(glassOfWater(page)).toBeVisible()
      await expectPasskeyToSignIn(page)
    })

    test('can leave the passkey for later and add it in Passkeys', async ({ page }, testInfo) => {
      await using _app = await enterCodeAtNewAddress(page, testInfo)
      await page.getByRole('button', { name: 'Not now' }).click()
      await expect(page).toHaveURL(`${NEW_ADDRESS}/`)
      await expect(glassOfWater(page)).toBeVisible()

      await page.goto(`${NEW_ADDRESS}/passkeys`)
      await page.getByRole('button', { name: 'Add passkey' }).click()

      await expect(page.getByText('Passkey added.')).toBeVisible()
      await expectPasskeyToSignIn(page)
    })
  })

  test('accepts the code in lower case and with spaces instead of dashes', async ({
    page,
    context,
  }) => {
    await logIn(page)
    const code = await createCode(page)
    await context.clearCookies()
    await page.goto('/login')

    await enterCode(page, ` ${code.toLowerCase().replaceAll('-', ' ')} `)

    await expect(createPasskey(page)).toBeVisible()
  })

  test('works only once', async ({ page, context }) => {
    await logIn(page)
    const code = await createCode(page)
    await context.clearCookies()
    await page.goto('/login')
    await enterCode(page, code)
    await expect(createPasskey(page)).toBeVisible()
    await context.clearCookies()
    await page.goto('/login')

    await enterCode(page, code)

    await expect(dialogAlert(page)).toHaveText(CODE_REFUSED_MESSAGE)
    await expectNoSession(context)
  })

  test.describe('as time passes', () => {
    test.use({ storedPasskey: false })

    test('still works 29 minutes after it was created', async ({ page }, testInfo) => {
      await using _app = await enterCodeAfter(page, testInfo, 29)

      await expect(createPasskey(page)).toBeVisible()
    })

    test('stops working 30 minutes after it was created', async ({ page, context }, testInfo) => {
      await using _app = await enterCodeAfter(page, testInfo, 30)

      await expect(dialogAlert(page)).toHaveText(CODE_REFUSED_MESSAGE)
      await expectNoSession(context)
    })
  })

  test('stops working when the person who created it logs out', async ({ page, context }) => {
    await logIn(page)
    const code = await createCode(page)
    await page.getByRole('link', { name: 'Back' }).click()
    await logOut(page)

    await enterCode(page, code)

    await expect(dialogAlert(page)).toHaveText(CODE_REFUSED_MESSAGE)
    await expectNoSession(context)
  })

  test('refuses a code that was never created and leaves the person signed out', async ({
    page,
    context,
  }) => {
    await page.goto('/login')

    await enterCode(page, 'AAAA-AAAA-AAAA')

    await expect(dialogAlert(page)).toHaveText(CODE_REFUSED_MESSAGE)
    await expectNoSession(context)
    await page.goto('/')
    await expect(page).toHaveURL('/login')
  })

  for (const [name, fail] of REQUEST_FAILURES) {
    test(`does not blame the code when the request ${name}`, async ({ page, context }) => {
      await page.goto('/login')
      await routePosts(page, fail)

      await enterCode(page, 'AAAA-AAAA-AAAA')

      await expect(dialogAlert(page)).toHaveText(LOG_OUT_FAILED_MESSAGE)
      await expectNoSession(context)
    })

    test(`shows an error in Passkeys when creating the code ${name}`, async ({ page }) => {
      await logIn(page)
      await openPasskeys(page)
      await page.route('**/api/auth/one-time-token/generate', fail)

      await page.getByRole('button', { name: 'Create entry code' }).click()

      await expect(page.getByRole('main').getByRole('alert')).toHaveText(LOG_OUT_FAILED_MESSAGE)
    })
  }

  test('stays signed in when the passkey could not be created', async ({ page, context }) => {
    await logIn(page)
    const code = await createCode(page)
    await context.clearCookies()
    await page.goto('/login')
    await enterCode(page, code)
    await page.route('**/api/auth/passkey/generate-register-options', (route) => route.abort())

    await createPasskey(page).click()

    await expect(dialogAlert(page)).toHaveText(REGISTRATION_FAILED_MESSAGE)
    await page.goto('/')
    await expect(homeTitle(page)).toBeVisible()
  })

  test('says so in Passkeys when the device already has a passkey', async ({ page }) => {
    await logIn(page)
    await openPasskeys(page)

    await page.getByRole('button', { name: 'Add passkey' }).click()

    await expect(page.getByRole('main').getByRole('alert')).toHaveText(PASSKEY_EXISTS_MESSAGE)
  })
})
