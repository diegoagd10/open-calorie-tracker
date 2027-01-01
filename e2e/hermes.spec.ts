import { expect, test } from './auth'
import {
  HERMES,
  HERMES_DASHBOARD,
  accessRequest,
  allow,
  callMcp,
  listTools,
  openFromApp,
  register,
  requestTokens,
  signInToConnect,
} from './mcp-client'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'
import { Tokens } from './tokens.model'

test.use({ storedPasskey: false })

test('Hermes Agent gets only the approved tools and loses access when disabled', async ({
  page,
  request,
}, info) => {
  const file = info.outputPath('app.sqlite')
  const app = await startSeparateApp(file, SEPARATE_APP_URL, '', 0, HERMES_DASHBOARD)
  let token: string
  try {
    await register(page)
    const challenge = await callMcp(request, null, 'tools/list')
    expect(challenge.status).toBe(401)
    expect(challenge.challenge).toContain('resource_metadata=')
    expect(challenge.challenge).not.toContain('scope=')
    const verifier = await signInToConnect(page, HERMES, 'water:read offline_access')
    await expect(page.getByRole('heading', { name: 'Connect Hermes Agent?' })).toBeVisible()
    await expect(page.getByText('You will return to gateway.example.com.')).toBeVisible()
    const tokens = await allow(page, request, HERMES, verifier)
    const refreshed = await requestTokens(request, {
      grant_type: 'refresh_token',
      client_id: HERMES.id,
      refresh_token: tokens.refresh_token,
    })
    expect(refreshed.status).toBe(200)
    token = Tokens.parse(JSON.parse(refreshed.body)).access_token
    expect((await listTools(request, token)).map(({ name }) => name)).toEqual(['get_water_log'])
    await page.goto(`${SEPARATE_APP_URL}/settings`)
    await expect(page.getByRole('link', { name: 'Hermes Agent Water: on' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Claude' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Hermes Agent Water: on' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Hermes Agent' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What Hermes Agent can reach' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What Claude can reach' })).toHaveCount(0)
  } finally {
    await app[Symbol.asyncDispose]()
  }
  await using _restarted = await startSeparateApp(file, SEPARATE_APP_URL)
  expect((await callMcp(request, token, 'tools/list')).status).toBe(401)
})

for (const [name, dashboard, client] of [
  ['an unconfigured gateway', '', HERMES],
  ['a different client', HERMES_DASHBOARD, { ...HERMES, id: HERMES.id + '-other' }],
  [
    'another host',
    HERMES_DASHBOARD,
    { ...HERMES, redirect: HERMES.redirect.replace('gateway.', 'other.') },
  ],
  ['another server', HERMES_DASHBOARD, { ...HERMES, redirect: HERMES.redirect + '-other' }],
  [
    'a redirect query',
    HERMES_DASHBOARD,
    { ...HERMES, redirect: HERMES.redirect + '?next=https://other.example.com' },
  ],
  ['an insecure dashboard', HERMES_DASHBOARD.replace('https:', 'http:'), HERMES],
] as const) {
  test(`Hermes refuses ${name}`, async ({ page }, info) => {
    await using app = await startSeparateApp(
      info.outputPath('app.sqlite'),
      SEPARATE_APP_URL,
      '',
      0,
      dashboard,
    )
    await register(page)
    const { url } = accessRequest(client)
    const response = await page.request.get(url, { maxRedirects: 0 })
    const location = new URL(response.headers().location ?? '/', app.url)
    expect(location.origin).toBe(app.url)
    expect(location.pathname).not.toBe('/connect')
    expect(location.searchParams.has('code')).toBe(false)
    await openFromApp(page, client, url)
    await expect(page).toHaveURL((address) => address.origin === app.url)
    await expect(page).not.toHaveURL(/\/connect|[?&](code|sig)=/)
  })
}
