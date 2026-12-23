import type { Locator, Page } from '@playwright/test'
import { expect, logIn, logOut, openSettings, test } from './auth'

const option = (page: Page, name: string): Locator =>
  page.getByRole('group', { name: 'Appearance' }).getByRole('radio', { name, exact: true })

const expectBackground = async (page: Page, expected: 'light' | 'dark'): Promise<void> => {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.createElement('canvas').getContext('2d')
        if (!canvas) throw new Error('Missing canvas')
        canvas.fillStyle = getComputedStyle(document.body).backgroundColor
        canvas.fillRect(0, 0, 1, 1)
        const [red = 0, green = 0, blue = 0, alpha = 0] = canvas.getImageData(0, 0, 1, 1).data
        if (alpha === 0) return 'unpainted'
        return red + green + blue > 382 ? 'light' : 'dark'
      }),
    )
    .toBe(expected)
}

test.describe('appearance', () => {
  test('follows the device by default and when it changes', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await logIn(page)
    await openSettings(page)

    await expect(option(page, 'System')).toBeChecked()
    await expectBackground(page, 'light')

    await page.emulateMedia({ colorScheme: 'dark' })
    await expectBackground(page, 'dark')
  })

  for (const { choice, chosen, device } of [
    { choice: 'Dark', chosen: 'dark', device: 'light' },
    { choice: 'Light', chosen: 'light', device: 'dark' },
  ] as const) {
    test(`keeps ${choice} on a ${device} device after a reload and after logging out`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: device })
      await logIn(page)
      await openSettings(page)

      await option(page, choice).check()
      await expectBackground(page, chosen)

      await page.reload()
      await expect(option(page, choice)).toBeChecked()
      await expectBackground(page, chosen)

      await logOut(page)
      await expectBackground(page, chosen)
    })
  }

  test('goes back to following the device when System is chosen', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await logIn(page)
    await openSettings(page)
    await option(page, 'Dark').check()
    await expectBackground(page, 'dark')

    await option(page, 'System').check()
    await expectBackground(page, 'light')

    await page.reload()
    await expect(option(page, 'System')).toBeChecked()
    await expectBackground(page, 'light')
  })

  test('applies the saved choice before the app scripts load', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await logIn(page)
    await openSettings(page)
    await option(page, 'Dark').check()
    await page.route('**/_next/static/**/*.js', (route) => route.abort())

    await page.reload()

    await expectBackground(page, 'dark')
  })
})
