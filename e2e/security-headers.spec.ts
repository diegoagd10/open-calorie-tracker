import { expect, logIn, test } from './auth'

const HEADERS: [string, string | RegExp][] = [
  ['content-security-policy', /frame-ancestors 'none'/],
  ['x-frame-options', 'DENY'],
  ['x-content-type-options', 'nosniff'],
  ['referrer-policy', 'same-origin'],
  ['strict-transport-security', 'max-age=31536000'],
]

test.describe('security headers', () => {
  for (const path of ['/login', '/', '/api/water-entries', '/api/auth/get-session', '/mcp']) {
    test(`are in the answer of ${path}`, async ({ request }) => {
      const headers = (await request.get(path, { maxRedirects: 0 })).headers()

      for (const [name, value] of HEADERS) expect(headers[name]).toMatch(value)
      expect(headers['x-powered-by']).toBeUndefined()
    })
  }

  test('stop another page from showing the app inside it', async ({ page, baseURL }) => {
    await logIn(page)
    const address = `${baseURL}/trap`
    await page.route(address, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<iframe title="trap" src="/settings"></iframe>',
      }),
    )
    const refused = page.waitForEvent('console', (message) =>
      message.text().includes("frame-ancestors 'none'"),
    )

    await page.goto(address)

    await refused
    await expect(
      page.frameLocator('iframe').getByRole('heading', { level: 1, name: 'Settings' }),
    ).toHaveCount(0)
  })
})
