import { expect, test } from '@playwright/test'
import { box, header, homeTitle, logIn, sameRow } from './auth'

test.describe('home page', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
  })

  test('shows the Food Log title under a header with the logo', async ({ page }) => {
    await expect(homeTitle(page)).toBeVisible()
    await expect(header(page).logo).toBeVisible()
  })

  test('groups the Settings link and the Log out button in the Main navigation', async ({
    page,
  }) => {
    const banner = header(page)

    await expect(banner.settings).toBeVisible()
    await expect(banner.logOut).toHaveText('Log out')
  })

  test('shows Log out on the right of the logo, in the same row', async ({ page }) => {
    const banner = header(page)

    const logo = await box(banner.logo)
    expect((await box(banner.logOut)).x).toBeGreaterThan(logo.x + logo.width)
    expect(await sameRow(banner.logo, banner.logOut)).toBe(true)
  })

  test('shows Settings as an icon link left of Log out, in the same row as the logo', async ({
    page,
  }) => {
    const banner = header(page)

    await expect(banner.settings).toHaveText('')
    await expect(banner.settings.locator('svg')).toHaveCount(1)
    const link = await box(banner.settings)
    expect(link.x + link.width).toBeLessThanOrEqual((await box(banner.logOut)).x)
    expect(await sameRow(banner.logo, banner.settings)).toBe(true)
  })

  for (const width of [390, 1280]) {
    test(`fits Settings and Log out in a ${width} px wide window`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      const banner = header(page)

      for (const control of [banner.settings, banner.logOut]) {
        await expect(control).toBeVisible()
        const bounds = await box(control)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
      }
    })
  }
})
