import { expect, loginPage, openPasskeys, test, useSharedSession } from './auth'

test.describe('passkeys', () => {
  test('lists the passkeys of the account and goes back to Settings', async ({ page }) => {
    await useSharedSession(page)

    await openPasskeys(page)

    const passkeys = page.getByRole('list', { name: 'Your passkeys' }).getByRole('listitem')
    await expect(passkeys).toHaveCount(1)
    await expect(passkeys).toContainText(/Added \w+ \d+, \d{4}/)
    await page.getByRole('link', { name: 'Back' }).click()
    await expect(page.getByRole('link', { name: 'Passkeys 1 passkey' })).toBeVisible()
  })

  for (const path of ['/passkeys', '/claude'])
    test(`sends ${path} to the login page without a session`, async ({ page }) => {
      await page.goto(path)

      await expect(page).toHaveURL('/login')
      await expect(loginPage(page).signIn).toBeVisible()
    })
})
