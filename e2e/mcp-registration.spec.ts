import { expect, test } from './auth'
import { AuthorizationServer } from './authorization-server.model'
import {
  GROK_BOT,
  LOCAL_APP,
  MCP_URL,
  accessRequest,
  connect,
  listTools,
  openFromApp,
  register,
  registerClient,
  requestTokens,
  signInToConnect,
} from './mcp-client'
import { RegisteredClient } from './registered-client.model'
import { SEPARATE_APP_URL, startSeparateApp } from './separate-app'
import type { SeparateApp } from './separate-app.model'

test.describe('registering an outside app', () => {
  test.use({ storedPasskey: false })

  let app: SeparateApp
  test.beforeEach(async ({ page }, testInfo) => {
    app = await startSeparateApp(testInfo.outputPath('app.sqlite'), SEPARATE_APP_URL)
    await register(page)
  })
  test.afterEach(async () => {
    await app[Symbol.asyncDispose]()
  })

  test('advertises where an app can register', async ({ request }) => {
    const discovery = await request.get(
      `${SEPARATE_APP_URL}/.well-known/oauth-authorization-server/api/auth`,
    )
    const server = AuthorizationServer.parse(await discovery.json())

    expect(server.registration_endpoint).toBe(`${SEPARATE_APP_URL}/api/auth/oauth2/register`)
    expect(server.code_challenge_methods_supported).toEqual(['S256'])
    expect(server.token_endpoint_auth_methods_supported).toContain('none')
  })

  test('registers an app, asks the owner, and issues a token it can use', async ({
    page,
    request,
  }) => {
    const created = await registerClient(request, GROK_BOT)
    expect(created.status).toBe(201)
    const registered = RegisteredClient.parse(JSON.parse(created.body))
    expect(registered.client_name).toBe(GROK_BOT.name)
    expect(registered.redirect_uris).toEqual([GROK_BOT.redirect])
    expect(registered.token_endpoint_auth_method).toBe('none')

    const client = { id: registered.client_id, redirect: GROK_BOT.redirect }
    await signInToConnect(page, client)
    await expect(page.getByRole('heading', { level: 1, name: 'Connect Grok Bot?' })).toBeVisible()
    await expect(page.getByText('You will return to grok.example.')).toBeVisible()

    const { access_token: token } = await connect(page, request, client)
    expect((await listTools(request, token)).map(({ name }) => name)).toContain('get_water_log')

    await page.goto(`${SEPARATE_APP_URL}/claude`)
    await expect(page.getByRole('heading', { name: 'What Grok Bot can reach' })).toBeVisible()
  })

  test('lets a local app register a localhost return address', async ({ request }) => {
    const created = await registerClient(request, LOCAL_APP)

    expect(created.status).toBe(201)
    expect(RegisteredClient.parse(JSON.parse(created.body)).redirect_uris).toEqual([
      LOCAL_APP.redirect,
    ])
  })

  test('refuses a return address that is neither https nor localhost', async ({ request }) => {
    const created = await registerClient(request, {
      name: 'Remote',
      redirect: 'http://grok.example/back',
    })

    expect(created.status).toBe(400)
    expect(created.body).toContain('invalid_redirect_uri')
  })

  test('refuses a token request that skips PKCE', async ({ page, request }) => {
    const created = await registerClient(request, GROK_BOT)
    const registered = RegisteredClient.parse(JSON.parse(created.body))
    const client = { id: registered.client_id, redirect: GROK_BOT.redirect }
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: client.id,
      redirect_uri: client.redirect,
      state: 'kept-by-the-app',
      scope: 'water:read',
      resource: MCP_URL,
    })
    await openFromApp(page, client, `${SEPARATE_APP_URL}/api/auth/oauth2/authorize?${query}`)
    await page.waitForURL(`${client.redirect}**`)
    const refused = new URL(page.url()).searchParams
    expect(refused.get('error')).toBe('invalid_request')
    expect(refused.get('code')).toBeNull()

    const answer = await requestTokens(request, {
      grant_type: 'authorization_code',
      client_id: client.id,
      redirect_uri: client.redirect,
      code: 'made-up',
      code_verifier: 'made-up',
    })
    expect(answer.status).toBeGreaterThanOrEqual(400)
    expect(answer.body).not.toContain('access_token')
  })

  test('keeps a registered app after the tracker restarts', async ({ page, request }, info) => {
    const file = info.outputPath('restart.sqlite')
    await app[Symbol.asyncDispose]()
    app = await startSeparateApp(file, SEPARATE_APP_URL)
    await register(page)
    const created = await registerClient(request, GROK_BOT)
    const registered = RegisteredClient.parse(JSON.parse(created.body))
    const client = { id: registered.client_id, redirect: GROK_BOT.redirect }

    await app[Symbol.asyncDispose]()
    app = await startSeparateApp(file, SEPARATE_APP_URL)

    const { access_token: token } = await connect(page, request, client)
    expect((await listTools(request, token)).length).toBeGreaterThan(0)
  })

  test('still refuses an app that never registered', async ({ page }) => {
    const client = { id: 'https://never-registered.example/client', redirect: GROK_BOT.redirect }
    const { url } = accessRequest(client)
    await openFromApp(page, client, url)
    await expect(page).toHaveURL((address) => address.origin === SEPARATE_APP_URL)
    await expect(page).not.toHaveURL(/\/connect|[?&]code=/)
  })
})
