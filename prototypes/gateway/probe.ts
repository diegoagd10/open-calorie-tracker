import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright'
import { z } from 'zod'
import { gateway, resource, callback, origin } from './gateway.ts'

const apiPort = z.coerce.number().int().min(1024).max(65535).parse(process.argv[2])
const api = 'http://127.0.0.1:' + apiPort
const keyPath = api + '/v1/settings/api-keys'
const args = {
  date: z.iso.date().parse(process.env['OCT_DAY'] ?? '2026-10-26'),
  timeZone: 'America/New_York',
}
const json = { 'content-type': 'application/json' }
const password = randomBytes(24).toString('hex')
const call = (name: string) => ({
  jsonrpc: '2.0',
  id: 2,
  method: 'tools/call',
  params: { name, arguments: args },
})
const tools = { jsonrpc: '2.0', id: 1, method: 'tools/list' }
const rpc = (url: string, body: unknown, accessToken?: string) =>
  fetch(url, {
    method: 'POST',
    headers: {
      ...json,
      accept: 'application/json, text/event-stream',
      ...(accessToken ? { authorization: 'Bearer ' + accessToken } : {}),
    },
    body: JSON.stringify(body),
  })

async function authorize(clientId: string) {
  const initial = await rpc(resource, tools)
  assert.equal(initial.status, 401)
  const metadata = initial.headers
    .get('www-authenticate')
    ?.match(/resource_metadata="([^"]+)"/)?.[1]
  assert(metadata && new URL(metadata).origin === origin)
  const protectedResource = z
    .object({
      resource: z.literal(resource),
      authorization_servers: z.tuple([z.literal(origin + '/api/auth')]),
    })
    .parse(await (await fetch(metadata)).json())
  const issuer = new URL(protectedResource.authorization_servers[0])
  const discovered = await fetch(
    origin + '/.well-known/oauth-authorization-server' + issuer.pathname,
  )
  const config = z
    .object({
      issuer: z.literal(issuer.href),
      authorization_endpoint: z.literal(issuer.href + '/oauth2/authorize'),
      token_endpoint: z.literal(issuer.href + '/oauth2/token'),
      code_challenge_methods_supported: z.array(z.string()),
      token_endpoint_auth_methods_supported: z.tuple([z.literal('none')]),
    })
    .parse(await discovered.json())
  assert(config.code_challenge_methods_supported.includes('S256'))
  console.log('Gateway: 401 challenge, resource and issuer discovered, S256 supported')
  const state = randomUUID()
  const verifier = randomBytes(32).toString('base64url')
  const params = { client_id: clientId, redirect_uri: callback, resource }
  const query = new URLSearchParams({
    ...params,
    state,
    response_type: 'code',
    scope: 'daily-log:read offline_access',
    prompt: 'consent',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } })
  page.setDefaultTimeout(5000)
  const exchange = (fields: Record<string, string>) =>
    fetch(config.token_endpoint, {
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, resource, ...fields }),
    })
  async function approve() {
    query.set('state', randomUUID())
    await page.goto(config.authorization_endpoint + '?' + query.toString())
    const consent = page.getByRole('button', { name: 'Allow read access' })
    await consent.waitFor()
    const path = process.env['CONSENT_PNG']
    if (path) await page.screenshot({ path })
    await consent.click()
    await page.waitForURL(callback + '?*')
    const returned = new URL(page.url()).searchParams
    assert.equal(returned.get('state'), query.get('state'))
    assert.equal(returned.get('iss'), issuer.href)
    const code = z.string().min(1).parse(returned.get('code'))
    return { ...params, grant_type: 'authorization_code', code, code_verifier: verifier }
  }
  let grant
  try {
    await page.goto(config.authorization_endpoint + '?' + query.toString())
    await page.getByLabel('Gateway password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForURL(callback + '?*')
    const denied = new URL(page.url()).searchParams
    assert.equal(denied.get('error'), 'access_denied')
    assert.equal(denied.get('state'), state)
    assert(!denied.has('code'))
    console.log('Consent denied. No code returned')
    const wrong = await exchange({
      ...(await approve()),
      code_verifier: randomBytes(32).toString('base64url'),
    })
    assert.equal(wrong.status, 400)
    console.log('Wrong PKCE verifier rejected')
    grant = await approve()
  } finally {
    await browser.close()
  }
  const response = await exchange(grant)
  assert.equal(response.status, 200)
  const tokens = z
    .object({ access_token: z.string(), refresh_token: z.string() })
    .parse(await response.json())
  console.log('Browser login, consent and PKCE exchange passed')
  const renewed = await exchange({
    grant_type: 'refresh_token',
    refresh_token: tokens.refresh_token,
  })
  assert.equal(renewed.status, 200)
  const rotated = z
    .object({ access_token: z.string(), refresh_token: z.string() })
    .parse(await renewed.json())
  assert(rotated.refresh_token !== tokens.refresh_token)
  console.log('Refresh token rotated')
  return { token: rotated.access_token, replay: () => exchange(grant) }
}

async function exercise(key: string, expected: unknown) {
  const { server, clientId } = await gateway(api, key, password)
  try {
    const { token, replay } = await authorize(clientId)
    assert.equal((await rpc(resource, tools, key)).status, 401)
    const handshake = await rpc(
      resource,
      {
        jsonrpc: '2.0',
        id: 0,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'local-probe', version: '1' },
        },
      },
      token,
    )
    assert.equal(handshake.status, 200)
    z.object({
      result: z.object({ serverInfo: z.object({ name: z.literal('open-calorie-tracker') }) }),
    }).parse(await handshake.json())
    assert.equal(
      (await rpc(resource, { jsonrpc: '2.0', method: 'notifications/initialized' }, token)).status,
      202,
    )
    console.log('MCP initialized')
    assert.equal((await rpc(resource, tools, token + 'x')).status, 401)
    assert.equal((await rpc(resource, [tools, call('log_water')], token)).status, 403)
    assert.equal((await rpc(resource, call('log_water'), token)).status, 403)
    console.log('Denied raw key, invalid bearer, batch and write')
    const listed = await rpc(resource, tools, token)
    assert.equal(listed.status, 200)
    const { result } = z
      .object({ result: z.object({ tools: z.array(z.object({ name: z.string() })) }) })
      .parse(await listed.json())
    assert.deepEqual(result.tools, [{ name: 'get_daily_log' }])
    const reply = await rpc(resource, call('get_daily_log'), token)
    assert.equal(reply.status, 200)
    const daily = z
      .object({ result: z.object({ structuredContent: z.record(z.string(), z.unknown()) }) })
      .parse(await reply.json())
    assert(
      isDeepStrictEqual(daily.result.structuredContent, expected),
      'MCP daily log differs from REST',
    )
    console.log(
      'tools/list 200 only get_daily_log. tools/call 200 matches OCT daily log',
      args.date,
    )
    assert.equal((await replay()).status, 400)
    console.log('Code replay rejected')
  } finally {
    server.close()
  }
}

const baseline = await rpc(api + '/v1/mcp', tools)
assert.equal(baseline.status, 401)
assert(!baseline.headers.has('www-authenticate'))
console.log('OCT: 401, no OAuth challenge')
const login = await fetch(api + '/v1/login', {
  method: 'POST',
  headers: json,
  redirect: 'error',
  body: JSON.stringify({ username: 'ana', password: 'correct-horse-battery-staple' }),
})
assert.equal(login.status, 200)
const { accessToken } = z.object({ accessToken: z.string() }).parse(await login.json())
const headers = { ...json, authorization: 'Bearer ' + accessToken }
const daily = await fetch(api + '/v1/daily-log?' + new URLSearchParams(args).toString(), {
  headers,
})
assert.equal(daily.status, 200)
const created = await fetch(keyPath, {
  method: 'POST',
  headers,
  body: JSON.stringify({ name: 'gateway-' + randomUUID(), expiresIn: '30d' }),
})
assert.equal(created.status, 201)
const { id, key } = z.object({ id: z.int(), key: z.string() }).parse(await created.json())
try {
  await exercise(key, await daily.json())
} finally {
  const removed = await fetch(keyPath + '/' + id, { method: 'DELETE', headers })
  assert.equal(removed.status, 204)
  console.log('Removed temporary API key')
}
