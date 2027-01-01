import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { expect, logIn, openSettings, test } from './auth'
import { TIME_ZONE } from './clock'
import { AuthorizationServer } from './authorization-server.model'
import {
  CLAUDE,
  CLAUDE_CODE,
  MCP_URL,
  UNKNOWN_APP,
  accessRequest,
  allow,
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
import { LoggedWater } from './logged-water.model'
import { ProtectedResource } from './protected-resource.model'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'
import type { SeparateApp } from './separate-app.model'
import { startTemps } from './temps'
import { WaterDay } from './water-day.model'

const WATER_TOOLS = ['get_water_log', 'log_water', 'update_water_entry', 'delete_water_entry']
const BROWSER_EVENT = /"type":"event"[^\n]*\n[^\n]*"platform":"javascript"/

const access = (page: Page, app: string): Locator =>
  page.getByRole('list', { name: `What ${app} can reach` }).getByRole('listitem')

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
      scopes_supported: [
        'food:read',
        'food:write',
        'water:read',
        'water:write',
        'weight:read',
        'weight:write',
        'goals:read',
        'goals:write',
      ],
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
      await expect(access(page, name)).toContainText([
        'Sees your food. Shows you each change in the chat first.',
        'Sees your water. Saves the amount you tell it.',
        'Sees your weight. Saves the weight you tell it.',
        'Sees your goals. Shows you each change in the chat first.',
      ])
      await expect(page.getByText(`You will return to ${host}.`)).toBeVisible()

      const { access_token: token } = await connect(page, request, client)
      const saved = LoggedWater.parse(JSON.parse((await logWater(request, token, 16)).text))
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
    const { id } = LoggedWater.parse(JSON.parse(text))

    await callTool(request, token, 'update_water_entry', { id, amount: 12.5, timeZone: TIME_ZONE })
    const changed = await logWater(request, token, 8, requestId)
    expect(LoggedWater.parse(JSON.parse(changed.text))).toMatchObject({ id, amount: 12.5 })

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
    expect(await readDay(page, request, token)).toEqual({ entries: [], total: 0, containers: [] })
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
    const { id } = LoggedWater.parse(JSON.parse((await logWater(request, token, 16)).text))

    await callTool(request, token, 'update_water_entry', { id, amount: 12.5, timeZone: TIME_ZONE })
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

    const names = (readOnly: boolean, destructive: boolean): string[] =>
      tools
        .filter(
          ({ annotations }) =>
            annotations.readOnlyHint === readOnly && annotations.destructiveHint === destructive,
        )
        .map(({ name }) => name)
        .sort()
    expect(names(true, false)).toEqual([
      'find_foods',
      'get_goals',
      'get_meals',
      'get_water_log',
      'get_weight_log',
      'preview_food_change',
    ])
    expect(names(false, false)).toEqual(['log_water', 'save_food_change'])
    expect(names(false, true)).toEqual([
      'delete_recipe',
      'delete_water_entry',
      'log_weigh_in',
      'save_food_deletion',
      'save_recipe',
      'set_daily_goal',
      'set_weight_goal',
      'update_water_entry',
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

        await page.goto(`${SEPARATE_APP_URL}/claude`)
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

      expect(await readDay(page, request, token)).toEqual({ entries: [], total: 0, containers: [] })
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
    await page.goto(`${SEPARATE_APP_URL}/claude`)
    await page.route('**/claude', (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback(),
    )

    await page.getByRole('button', { name: 'Disconnect' }).click()

    await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Disconnect' })).toBeEnabled()
    await expect.poll(temps.received).toMatch(BROWSER_EVENT)
  })

  test('disconnects an app when the connection returns', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/claude`)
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

  test('says in Settings what Claude can reach', async ({ page, request }) => {
    await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/settings`)

    await expect(page.getByRole('link', { name: 'Grok Bot Not connected' })).toBeVisible()
    await expect(page.getByRole('link', { name: /^Hermes Agent/ })).toHaveCount(0)
    await page.goto(`${SEPARATE_APP_URL}/hermes-agent`)
    await expect(page).toHaveURL(`${SEPARATE_APP_URL}/settings`)
    await page.getByRole('link', { name: 'Claude Food, water, weight, goals: on' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Claude' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What Grok Bot can reach' })).toHaveCount(0)
    await page.getByRole('switch', { name: 'Weight' }).click()
    await expect(access(page, 'Claude').nth(2)).toContainText('can’t see or change your weight')
    await page.getByRole('link', { name: 'Back' }).click()
    await expect(page.getByRole('link', { name: 'Claude Food, water, goals: on' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Grok Bot Not connected' })).toBeVisible()
  })

  test('gives only the areas left on when connecting', async ({ page, request }) => {
    const verifier = await signInToConnect(page, CLAUDE)
    await page.getByRole('switch', { name: 'Weight' }).uncheck()
    await expect(access(page, 'Claude')).toContainText([
      'Sees your food.',
      'Sees your water.',
      'Claude can’t see or change your weight.',
      'Sees your goals.',
    ])
    for (const area of ['Food', 'Water', 'Goals'])
      await page.getByRole('switch', { name: area }).uncheck()
    await expect(page.getByRole('button', { name: 'Allow' })).toBeDisabled()
    await page.getByRole('switch', { name: 'Water' }).check()

    const { access_token: token } = await allow(page, request, CLAUDE, verifier)

    expect((await listTools(request, token)).map(({ name }) => name)).toEqual(WATER_TOOLS)
    await page.goto(`${SEPARATE_APP_URL}/claude`)
    await expect(access(page, 'Claude').first()).toContainText('Connect it again to allow it.')
    await expect(page.getByRole('switch', { name: 'Food' })).toHaveCount(0)
    await expect(page.getByRole('switch', { name: 'Water' })).toBeChecked()
  })

  test('turns an area off and on again without connecting again', async ({ page, request }) => {
    const { access_token: token } = await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/claude`)
    const water = page.getByRole('switch', { name: 'Water' })

    await water.click()
    await expect(access(page, 'Claude')).toContainText([
      'Sees your food.',
      'Claude can’t see or change your water.',
      'Sees your weight.',
      'Sees your goals.',
    ])

    const names = (await listTools(request, token)).map(({ name }) => name)
    expect(names).toHaveLength(12)
    expect(names.filter((name) => WATER_TOOLS.includes(name))).toEqual([])
    expect(
      (await callMcp(request, token, 'tools/call', { name: 'log_water', arguments: {} })).body,
    ).toContain('log_water')

    await page.reload()
    await expect(water).not.toBeChecked()
    await water.click()
    await expect(access(page, 'Claude').nth(1)).toContainText('Sees your water.')
    expect(await listTools(request, token)).toHaveLength(16)
  })

  test('shows and reports an area that could not be changed', async ({ page, request }) => {
    await using temps = await startTemps()
    const { access_token: token } = await connect(page, request, CLAUDE)
    await page.goto(`${SEPARATE_APP_URL}/claude`)
    const water = page.getByRole('switch', { name: 'Water' })
    const failing = await page.route('**/claude', (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.fallback(),
    )

    await water.click()

    await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
    await expect(water).toBeChecked()
    await expect.poll(temps.received).toMatch(BROWSER_EVENT)
    expect(await listTools(request, token)).toHaveLength(16)
    await failing.dispose()
    await water.click()
    await expect(water).not.toBeChecked()
  })

  test('stops an app at once when the user disconnects it', async ({ page, request }) => {
    const tokens = await connect(page, request, CLAUDE)
    await logWater(request, tokens.access_token, 8)

    await page.goto(`${SEPARATE_APP_URL}/claude`)
    await expect(page.getByRole('heading', { level: 1, name: 'Claude' })).toBeVisible()
    await expect(page.getByText(MCP_URL)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What Claude can reach' })).toBeVisible()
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
    await page.goto(`${SEPARATE_APP_URL}/claude`)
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

    expect(await listTools(request, token)).toHaveLength(16)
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
    await expect(page.getByRole('link', { name: /^Claude/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^Grok Bot/ })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^Hermes Agent/ })).toHaveCount(0)
    await page.goto('/claude')
    await expect(page).toHaveURL('/settings')
    await page.goto('/grok-bot')
    await expect(page).toHaveURL('/settings')
    await page.goto('/hermes-agent')
    await expect(page).toHaveURL('/settings')
  })
})
