import { expect, test } from '@playwright/test'
import { box, header, homeTitle, logIn, logOut, sameRow, settingsTitle } from './auth'

test.describe('settings navigation', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
  })

  test('opens Settings from the Settings link on the Food Log', async ({ page }) => {
    await header(page).settings.click()

    await expect(page).toHaveURL('/settings')
    await expect(settingsTitle(page)).toBeVisible()
  })

  test('groups the Food Log link and the Log out button in the Main navigation', async ({
    page,
  }) => {
    await page.goto('/settings')
    const banner = header(page)

    await expect(banner.foodLog).toBeVisible()
    await expect(banner.logOut).toBeVisible()
  })

  test('shows the logo on the left, and Food Log and Log out on the right in its row', async ({
    page,
  }) => {
    await page.goto('/settings')
    const banner = header(page)
    await expect(settingsTitle(page)).toBeVisible()

    const logo = await box(banner.logo)
    for (const control of [banner.foodLog, banner.logOut]) {
      expect((await box(control)).x).toBeGreaterThan(logo.x + logo.width)
      expect(await sameRow(banner.logo, control)).toBe(true)
    }
  })

  test('goes back to the Food Log from the Food Log link', async ({ page }) => {
    await page.goto('/settings')

    await header(page).foodLog.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
  })

  test('logs out from Settings', async ({ page, context }) => {
    await header(page).settings.click()
    await expect(settingsTitle(page)).toBeVisible()

    await logOut(page)

    expect(await context.cookies()).toEqual([])
  })

  test('does not bring Settings back with the Back button after logging out', async ({ page }) => {
    await header(page).settings.click()
    await expect(settingsTitle(page)).toBeVisible()
    await logOut(page)

    await page.goBack()

    await expect(page).toHaveURL('/login')
    await expect(settingsTitle(page)).toHaveCount(0)
  })
})
