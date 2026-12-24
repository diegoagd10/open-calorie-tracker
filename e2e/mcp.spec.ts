import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import type { APIRequestContext, Page } from '@playwright/test'
import { expect, logIn, openSettings, settingsTitle, test } from './auth'
import { AuthorizationServer } from './authorization-server.model'
import {
  CLAUDE,
  CLAUDE_CODE,
  MCP_URL,
  UNKNOWN_APP,
  accessRequest,
  callMcp,
  callTool,
  connect,
  listTools,
  logWater,
  openFromApp,
  register,
  requestTokens,
  returnedTo,
  signInToConnect,
} from './mcp-client'
import { ProtectedResource } from './protected-resource.model'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'
import type { SeparateApp } from './separate-app.model'
import { startTemps } from './temps'
import { WaterDay } from './water-day.model'
import { WaterEntry } from './water-entry.model'

const BROWSER_EVENT = /"type":"event"[^\n]*\n[^\n]*"platform":"javascript"/

const readDay = async (
  page: Page,
  request: APIRequestContext,
  token: string,
): Promise<WaterDay> => {
  const today = await page.evaluate(() => ({
    date: new Date().toLocaleDateString('en-CA'),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }))
  const { text } = await callTool(request, token, 'get_water_log', today)
  return WaterDay.parse(JSON.parse(text))
}

test.describe('connecting an outside app', () => {
  test.use({ storedPasskey: false })

  let app: SeparateApp
  test.beforeEach(async ({ page }, testInfo) => {
    app = await startSeparateApp(testInfo.outputPath('app.sqlite'), SEPARATE_APP_URL)
    await register(page)
  })
  test.afterEach(async () => {
    await app[Symbol.asyncDispose]()
  })

  test('tells an app without access where to sign in', async ({ request }) => {
    const refused = await callMcp(request, null, 'tools/list')
    expect(refused.status).toBe(401)
    const metadata = /resource_metadata="([^"]+)"/.exec(refused.challenge)
    const about = await request.get(metadata?.[1] ?? '')
    const resource = ProtectedResource.parse(await about.json())
    expect(resource).toEqual({
      resource: MCP_URL,
      authorization_servers: [`${SEPARATE_APP_URL}/api/auth`],
      scopes_supported: ['water:read', 'water:write'],
    })

    const discovery = await request.get(
      `${SEPARATE_APP_URL}/.well-known/oauth-authorization-server/api/auth`,
    )
    const server = AuthorizationServer.parse(await discovery.json())
    expect(server.issuer).toBe(resource.authorization_servers[0])
    expect(server.client_id_metadata_document_supported).toBe(true)
    expect(server.token_endpoint_auth_methods_supported).toContain('none')
    expect(server.code_challenge_methods_supported).toEqual(['S256'])
    expect(server.registration_endpoint).toBeUndefined()
  })

  for (const [name, client, host] of [
    ['Claude', CLAUDE, 'claude.ai'],
    ['Claude Code', CLAUDE_CODE, 'localhost'],
  ] as const) {
    test(`asks before connecting ${name} and logs the water it sends`, async ({
      page,
      request,
    }) => {
      await signInToConnect(page, client)
      await expect(page.getByRole('heading', { level: 1, name: `Connect ${name}?` })).toBeVisible()
      await expect(page.getByText('See your water.')).toBeVisible()
      await expect(page.getByText('Log, change and delete water.')).toBeVisible()
      await expect(page.getByText(`You will return to ${host}.`)).toBeVisible()

      const { access_token: token } = await connect(page, request, client)
      const saved = WaterEntry.parse(JSON.parse((await logWater(request, token, 16)).text))
      expect(saved.amount).toBe(16)

      await page.goto(`${SEPARATE_APP_URL}/water`)
      const entries = page.getByRole('list', { name: 'Water you drank' }).getByRole('listitem')
      await expect(entries).toHaveCount(1)
      await expect(entries).toContainText('16 fl oz')
    })
  }

  test('saves a repeated request once', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    const requestId = randomUUID()

    const first = await logWater(request, token, 8, requestId)
    const second = await logWater(request, token, 8, requestId)

    expect(second).toEqual(first)
    expect((await readDay(page, request, token)).entries).toHaveLength(1)
  })

  test('answers a repeated request with the entry as it is now', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    const requestId = randomUUID()
    const { text } = await logWater(request, token, 8, requestId)
    const { id } = WaterEntry.parse(JSON.parse(text))

    await callTool(request, token, 'update_water_entry', { id, amount: 12.5 })
    const changed = await logWater(request, token, 8, requestId)
    expect(WaterEntry.parse(JSON.parse(changed.text))).toMatchObject({ id, amount: 12.5 })

    await callTool(request, token, 'delete_water_entry', { id })
    const missing = await logWater(request, token, 8, requestId)
    expect(missing).toEqual({ failed: true, text: 'This entry does not exist' })
    expect((await readDay(page, request, token)).entries).toEqual([])
  })

  test('refuses an amount over the limit and saves nothing', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)

    const refused = await logWater(request, token, 128.1)

    expect(refused.failed).toBe(true)
    expect(refused.text).toContain('amount')
    expect(await readDay(page, request, token)).toEqual({ entries: [], total: 0 })
  })

  test('answers with an error when the time zone does not exist', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)

    const refused = await callTool(request, token, 'get_water_log', {
      date: '2026-12-23',
      timeZone: 'Mars/Olympus',
    })

    expect(refused.failed).toBe(true)
    expect(refused.text).toContain('timeZone')
  })

  test('reads, changes and deletes entries', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    await logWater(request, token, 8)
    const { id } = WaterEntry.parse(JSON.parse((await logWater(request, token, 16)).text))

    await callTool(request, token, 'update_water_entry', { id, amount: 12.5 })
    const changed = await readDay(page, request, token)
    expect(changed.entries.map(({ amount }) => amount)).toEqual([12.5, 8])
    expect(changed.total).toBe(20.5)

    await callTool(request, token, 'delete_water_entry', { id })
    expect((await readDay(page, request, token)).total).toBe(8)

    const missing = await callTool(request, token, 'delete_water_entry', { id })
    expect(missing.failed).toBe(true)
    expect(missing.text).toBe('This entry does not exist')
  })

  test('says which tools only read and which can remove data', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)

    const tools = await listTools(request, token)

    expect(tools.map(({ name, annotations }) => ({ name, ...annotations }))).toMatchObject([
      { name: 'get_water_log', readOnlyHint: true, destructiveHint: false },
      { name: 'log_water', readOnlyHint: false, destructiveHint: false },
      { name: 'update_water_entry', readOnlyHint: false, destructiveHint: true },
      { name: 'delete_water_entry', readOnlyHint: false, destructiveHint: true },
    ])
  })

  test('gives an app that only asked to read no way to write', async ({ page, request }) => {
    const { access_token: token } = await connect(
      page,
      request,
      CLAUDE,
      'water:read offline_access',
    )

    expect((await listTools(request, token)).map(({ name }) => name)).toEqual(['get_water_log'])
    const refused = await callMcp(request, token, 'tools/call', {
      name: 'log_water',
      arguments: { amount: 8, requestId: randomUUID() },
    })
    expect(refused.body).toContain('log_water')
    expect((await readDay(page, request, token)).entries).toEqual([])
  })

  test('gives no access when the user cancels', async ({ page }) => {
    await signInToConnect(page, CLAUDE)
    await page.getByRole('button', { name: 'Cancel' }).click()

    const answer = await returnedTo(page, CLAUDE)

    expect(answer.get('error')).toBe('access_denied')
    expect(answer.get('code')).toBeNull()
  })

  test.describe('refusing access that the owner did not give', () => {
    for (const [name, client] of [
      ['an unknown app', { id: UNKNOWN_APP.id, redirect: CLAUDE.redirect }],
      ['an unknown app with its own return address', UNKNOWN_APP],
      ['Claude with another return address', { ...CLAUDE, redirect: UNKNOWN_APP.redirect }],
    ] as const) {
      test(`refuses ${name} without leaving the tracker`, async ({ page, request }) => {
        const { url, verifier } = accessRequest(client)
        await openFromApp(page, client, url)
        await expect(page).toHaveURL((address) => address.origin === SEPARATE_APP_URL)
        await expect(page).not.toHaveURL(/\/connect|[?&]code=/)

        const answer = await requestTokens(request, {
          grant_type: 'authorization_code',
          client_id: client.id,
          redirect_uri: client.redirect,
          code: 'made-up',
          code_verifier: verifier,
        })
        expect(answer.status).toBeGreaterThanOrEqual(400)
        expect(answer.body).not.toContain('access_token')

        await page.goto(`${SEPARATE_APP_URL}/settings`)
        await expect(page.getByText(MCP_URL)).toBeVisible()
        await expect(page.getByRole('button', { name: 'Disconnect' })).toHaveCount(0)
      })
    }

    test('does not let an app register itself', async ({ request }) => {
      const answer = await request.post(`${SEPARATE_APP_URL}/api/auth/oauth2/register`, {
        data: {
          client_name: 'Random',
          redirect_uris: [UNKNOWN_APP.redirect],
          token_endpoint_auth_method: 'none',
        },
      })

      expect(answer.status()).toBe(403)
      expect(await answer.text()).toContain('access_denied')
    })

    test('refuses tokens the tracker did not issue', async ({ page, request }) => {
      const { access_token: token } = await connect(page, request, CLAUDE)
      const [header = '', claims = ''] = token.split('.')
      const content = `${header}.${claims}`
      const { privateKey } = generateKeyPairSync('ed25519')
      const signature = sign(null, Buffer.from(content), privateKey).toString('base64url')
      const unsigned = Buffer.from('{"alg":"none"}').toString('base64url')

      for (const forged of ['made-up', `${unsigned}.${claims}.`, `${content}.${signature}`]) {
        const refused = await callMcp(request, forged, 'tools/call', {
          name: 'log_water',
          arguments: { amount: 8, requestId: randomUUID() },
        })
        expect(refused.status).toBe(401)
      }

      expect(await readDay(page, request, token)).toEqual({ entries: [], total: 0 })
    })

    test('does not offer to connect when the request was changed', async ({ page }) => {
      await signInToConnect(page, CLAUDE, 'water:read')
      const changed = new URL(page.url())
      changed.searchParams.set('scope', 'water:read water:write')

      await page.goto(changed.toString())

      await expect(page.getByText('This request is not valid.')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Allow' })).toHaveCount(0)
    })
  })

  test('shows and reports a choice that could not be sent', async ({ page }) => {
    await using temps = await startTemps()
    await signInToConnect(page, CLAUDE)
    await page.route('**/api/auth/oauth2/consent', (route) => route.abort())

    await page.getByRole('button', { name: 'Allow' }).click()

    await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Allow' })).toBeEnabled()
    await expect.poll(temps.received).toMatch(BROWSER_EVENT)
  })

  test('shows and reports a disconnect that the server could not save', async ({
    page,
    request,
  }) => {
    await using temps = await startTemps()
    await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/settings`)
    await page.route('**/settings', (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback(),
    )

    await page.getByRole('button', { name: 'Disconnect' }).click()

    await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Disconnect' })).toBeEnabled()
    await expect.poll(temps.received).toMatch(BROWSER_EVENT)
  })

  test('disconnects an app when the connection returns', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/settings`)
    const disconnect = page.getByRole('button', { name: 'Disconnect' })
    const refused = page.waitForEvent('requestfailed', (sent) => sent.method() === 'POST')
    await page.context().setOffline(true)
    await disconnect.click()
    await refused
    await expect(disconnect).toBeDisabled()
    expect((await callMcp(request, token, 'tools/list')).status).toBe(200)

    await page.context().setOffline(false)

    await expect(disconnect).toHaveCount(0)
    expect((await callMcp(request, token, 'tools/list')).status).toBe(401)
  })

  test('stops an app at once when the user disconnects it in Settings', async ({
    page,
    request,
  }) => {
    const tokens = await connect(page, request, CLAUDE)
    await logWater(request, tokens.access_token, 8)

    await page.goto(`${SEPARATE_APP_URL}/settings`)
    await expect(settingsTitle(page)).toBeVisible()
    await expect(page.getByText(MCP_URL)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Claude', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Disconnect' }).click()
    await expect(page.getByRole('button', { name: 'Disconnect' })).toHaveCount(0)

    expect((await callMcp(request, tokens.access_token, 'tools/list')).status).toBe(401)
    const renewed = await requestTokens(request, {
      grant_type: 'refresh_token',
      client_id: CLAUDE.id,
      refresh_token: tokens.refresh_token,
    })
    expect(renewed.status).toBe(400)
  })

  test('keeps old access closed when the user connects a disconnected app again', async ({
    page,
    request,
  }) => {
    const { access_token: before } = await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/settings`)
    await page.getByRole('button', { name: 'Disconnect' }).click()
    await expect(page.getByRole('button', { name: 'Disconnect' })).toHaveCount(0)

    const { access_token: after } = await connect(
      page,
      request,
      CLAUDE,
      'water:read offline_access',
    )
    const refused = await callMcp(request, before, 'tools/call', {
      name: 'log_water',
      arguments: { amount: 8, requestId: randomUUID() },
    })

    expect(refused.status).toBe(401)
    expect((await readDay(page, request, after)).entries).toEqual([])
  })

  test('keeps an app connected after the user logs out', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/settings`)
    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page).toHaveURL(`${SEPARATE_APP_URL}/login`)

    expect(await listTools(request, token)).toHaveLength(4)
  })

  test('keeps the access of an app apart from the session of the user', async ({
    page,
    request,
  }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    expect((await callMcp(page.request, null, 'tools/list')).status).toBe(401)

    const answer = await request.post(`${SEPARATE_APP_URL}/api/water-entries`, {
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': randomUUID() },
      data: { amount: 8 },
    })
    expect(answer.status()).toBe(401)
  })
})

test.describe('without a public address', () => {
  test('offers no way to connect outside apps', async ({ page, request }) => {
    expect((await request.post('/mcp', { data: {} })).status()).toBe(404)

    await logIn(page)
    await openSettings(page)
    await expect(page.getByText('Connected apps')).toHaveCount(0)
  })
})
