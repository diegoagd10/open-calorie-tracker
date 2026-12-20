import { expect, test } from '@playwright/test'
import { header, homeTitle, logIn, logOut, logOutButton, openSettings, settingsTitle } from './auth'

test.describe('settings', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page)
    await openSettings(page)
  })

  test('shows the Log out button', async ({ page }) => {
    await expect(logOutButton(page)).toBeVisible()
  })

  test('goes back home from the logo', async ({ page }) => {
    await header(page).logo.click()

    await expect(page).toHaveURL('/')
    await expect(homeTitle(page)).toBeVisible()
  })

  test('stays on Settings after a reload', async ({ page }) => {
    await page.reload()

    await expect(page).toHaveURL('/settings')
    await expect(settingsTitle(page)).toBeVisible()
  })

  test('logs out from Settings', async ({ page, context }) => {
    await logOut(page)

    expect(await context.cookies()).toEqual([])
  })
})
