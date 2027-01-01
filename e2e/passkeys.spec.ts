import type { Locator, Page } from '@playwright/test'
import {
  LOG_OUT_FAILED_MESSAGE,
  SIGN_IN_FAILED_MESSAGE,
  expect,
  homeTitle,
  loginPage,
  openPasskeys,
  registrationPage,
  routePosts,
  test,
  useSharedSession,
} from './auth'
import { startSeparateApp } from './separate-app'

const ONLY_PASSKEY_MESSAGE = 'This is your only passkey. Add another one before you delete it.'

const savedPasskeys = (page: Page): Locator =>
  page.getByRole('list', { name: 'Your passkeys' }).getByRole('listitem')
const askToDelete = (passkey: Locator): Promise<void> =>
  passkey.getByRole('button', { name: /^Delete / }).click()
const confirmDelete = (page: Page): Promise<void> =>
  page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()

const addPasskeyOnEachDevice = async (oldDevice: Page, url: string): Promise<Page> => {
  await oldDevice.goto(`${url}/register`)
  await registrationPage(oldDevice).create.click()
  await expect(homeTitle(oldDevice)).toBeVisible()

  const newDevice = await oldDevice.context().newPage()
  const cdp = await newDevice.context().newCDPSession(newDevice)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
  await newDevice.goto(`${url}/passkeys`)
  await newDevice.getByRole('button', { name: 'Add passkey' }).click()
  await expect(savedPasskeys(newDevice)).toHaveCount(2)
  return newDevice
}

test.describe('passkeys', () => {
  test.describe('with one on an old device and one on a new device', () => {
    test.use({ storedPasskey: false })

    test('deletes the old one, and only the new one still signs in', async ({
      page: oldDevice,
    }, testInfo) => {
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      const newDevice = await addPasskeyOnEachDevice(oldDevice, app.url)

      await askToDelete(savedPasskeys(newDevice).first())
      await confirmDelete(newDevice)

      await expect(newDevice.getByRole('dialog')).toBeHidden()
      await expect(savedPasskeys(newDevice)).toHaveCount(1)
      await newDevice.goto(`${app.url}/settings`)
      await newDevice.getByRole('button', { name: 'Log out' }).click()
      await expect(loginPage(newDevice).signIn).toBeVisible()
      await oldDevice.bringToFront()
      await oldDevice.goto(`${app.url}/login`)
      await loginPage(oldDevice).signIn.click()
      await expect(loginPage(oldDevice).alert).toHaveText(SIGN_IN_FAILED_MESSAGE)
      await newDevice.bringToFront()
      await loginPage(newDevice).signIn.click()
      await expect(homeTitle(newDevice)).toBeVisible()
    })

    test('keeps it when the person cancels', async ({ page: oldDevice }, testInfo) => {
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      const newDevice = await addPasskeyOnEachDevice(oldDevice, app.url)

      await askToDelete(savedPasskeys(newDevice).first())
      await newDevice.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

      await expect(newDevice.getByRole('dialog')).toBeHidden()
      await newDevice.reload()
      await expect(savedPasskeys(newDevice)).toHaveCount(2)
    })

    test('keeps the last one when another page already deleted the other', async ({
      page: oldDevice,
    }, testInfo) => {
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      const newDevice = await addPasskeyOnEachDevice(oldDevice, app.url)
      await oldDevice.goto(`${app.url}/passkeys`)
      await expect(savedPasskeys(oldDevice)).toHaveCount(2)
      await askToDelete(savedPasskeys(newDevice).first())
      await confirmDelete(newDevice)
      await expect(savedPasskeys(newDevice)).toHaveCount(1)

      await askToDelete(savedPasskeys(oldDevice).last())
      await confirmDelete(oldDevice)

      await expect(oldDevice.getByRole('dialog').getByRole('alert')).toHaveText(
        ONLY_PASSKEY_MESSAGE,
      )
      await oldDevice.reload()
      await expect(savedPasskeys(oldDevice)).toHaveCount(1)
      await expect(savedPasskeys(oldDevice).getByRole('button')).toHaveCount(0)
    })

    test('says when it could not be deleted, and deletes it on another try', async ({
      page: oldDevice,
    }, testInfo) => {
      await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
      const newDevice = await addPasskeyOnEachDevice(oldDevice, app.url)
      await askToDelete(savedPasskeys(newDevice).first())
      const failing = await routePosts(newDevice, (route) => route.fulfill({ status: 500 }))
      await confirmDelete(newDevice)
      await expect(newDevice.getByRole('dialog').getByRole('alert')).toHaveText(
        LOG_OUT_FAILED_MESSAGE,
      )
      await failing.dispose()

      await confirmDelete(newDevice)

      await expect(newDevice.getByRole('dialog')).toBeHidden()
      await expect(savedPasskeys(newDevice)).toHaveCount(1)
    })

    for (const lost of ['request', 'answer'])
      test(`waits for the connection when the ${lost} is lost, and then deletes it`, async ({
        page: oldDevice,
      }, testInfo) => {
        await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'))
        const newDevice = await addPasskeyOnEachDevice(oldDevice, app.url)
        await askToDelete(savedPasskeys(newDevice).first())
        const { promise: lostOnce, resolve: loseOnce } = Promise.withResolvers<void>()
        const failing = await routePosts(newDevice, async (route) => {
          if (lost === 'answer') await route.fetch()
          await route.abort()
          loseOnce()
        })
        await confirmDelete(newDevice)
        await lostOnce

        await failing.dispose()

        await expect(newDevice.getByRole('dialog')).toBeHidden({ timeout: 15_000 })
        await expect(savedPasskeys(newDevice)).toHaveCount(1)
      })
  })

  test('lists the passkeys of the account and goes back to Settings', async ({ page }) => {
    await useSharedSession(page)

    await openPasskeys(page)

    const passkeys = page.getByRole('list', { name: 'Your passkeys' }).getByRole('listitem')
    await expect(passkeys).toHaveCount(1)
    await expect(passkeys).toContainText(/Added \w+ \d+, \d{4}/)
    await page.getByRole('link', { name: 'Back' }).click()
    await expect(page.getByRole('link', { name: 'Passkeys 1 passkey' })).toBeVisible()
  })

  for (const path of ['/passkeys', '/claude', '/claude-code', '/grok-bot', '/hermes-agent'])
    test(`sends ${path} to the login page without a session`, async ({ page }) => {
      await page.goto(path)

      await expect(page).toHaveURL('/login')
      await expect(loginPage(page).signIn).toBeVisible()
    })
})
