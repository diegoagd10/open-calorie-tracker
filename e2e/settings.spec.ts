import { expect, header, homeTitle, logIn, logOutButton, openSettings, test } from './auth'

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
})
