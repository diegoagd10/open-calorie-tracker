import { expect, expectNoSession, homeTitle, registrationPage, test } from './auth'
import { startSeparateApp } from './separate-app'

const PUBLIC_ADDRESS = 'http://calories.localhost:3203'
const SETUP_CODE = 'only-the-owner-knows-this'

test.use({ storedPasskey: false })

test.describe('registration at a public address', () => {
  test('is closed until the owner sets a setup code', async ({ page, request }, testInfo) => {
    await using app = await startSeparateApp(testInfo.outputPath('app.sqlite'), PUBLIC_ADDRESS)

    await page.goto(PUBLIC_ADDRESS)

    await expect(page).toHaveURL(`${PUBLIC_ADDRESS}/register`)
    await expect(
      page.getByText('Set SETUP_CODE on the server to create the account.'),
    ).toBeVisible()
    await expect(registrationPage(page).create).toHaveCount(0)
    const answer = await request.get(`${app.url}/api/auth/passkey/generate-register-options`)
    expect(answer.status()).toBe(403)
  })

  test('refuses a wrong setup code and creates the account with the right one', async ({
    page,
    context,
  }, testInfo) => {
    await using _app = await startSeparateApp(
      testInfo.outputPath('app.sqlite'),
      PUBLIC_ADDRESS,
      SETUP_CODE,
    )
    await page.goto(PUBLIC_ADDRESS)
    const code = page.getByLabel('Setup code')

    for (const wrong of ['', 'a-guess']) {
      await code.fill(wrong)
      await registrationPage(page).create.click()
      await expect(registrationPage(page).alert).toHaveText(
        'We couldn’t create your account. Check the setup code and try again.',
      )
      await expectNoSession(context)
    }
    await page.goto(PUBLIC_ADDRESS)
    await expect(page).toHaveURL(`${PUBLIC_ADDRESS}/register`)

    await code.fill(SETUP_CODE)
    await registrationPage(page).create.click()

    await expect(page).toHaveURL(`${PUBLIC_ADDRESS}/`)
    await expect(homeTitle(page)).toBeVisible()
  })
})
