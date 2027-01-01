import { expect, logIn, openSettings, test } from './auth'
import { HERMES_DASHBOARD, register } from './mcp-client'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'

test('shows the Passkeys heading above the Passkeys row', async ({ page }) => {
  await logIn(page)
  await openSettings(page)

  await expect(page.getByRole('heading', { name: 'Passkeys', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Passkeys/ })).toBeVisible()
  await page.getByRole('link', { name: /^Passkeys/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Passkeys' })).toBeVisible()
})

test.describe('outside apps', () => {
  test.use({ storedPasskey: false })

  test('shows the Apps heading above the outside-app rows', async ({ page }, info) => {
    await using _app = await startSeparateApp(
      info.outputPath('app.sqlite'),
      SEPARATE_APP_URL,
      '',
      0,
      HERMES_DASHBOARD,
    )
    await register(page)
    await page.goto(`${SEPARATE_APP_URL}/settings`)

    await expect(page.getByRole('heading', { name: 'Apps', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Passkeys', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Claude Not connected' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Claude Code Not connected' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Grok Bot Not connected' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Hermes Agent Not connected' })).toBeVisible()
    await page.getByRole('link', { name: 'Claude Not connected' }).click()
    await expect(page).toHaveURL(`${SEPARATE_APP_URL}/claude`)
    await expect(page.getByRole('heading', { level: 1, name: 'Claude' })).toBeVisible()
  })
})
