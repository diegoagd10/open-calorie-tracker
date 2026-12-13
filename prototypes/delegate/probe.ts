import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { chromium } from 'playwright'
import { z } from 'zod'
import { callback, issuer, read, resource, scopes, startIssuer } from './issuer.ts'
import { startResource } from './resource.ts'

const random = () => randomBytes(32).toString('base64url')
const rpc = (method: string, token?: string, params: object = {}) =>
  fetch(resource, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })

const discover = async () => {
  const response = await rpc('tools/list')
  assert.equal(response.status, 401)
  const path = response.headers.get('www-authenticate')?.match(/resource_metadata="([^"]+)"/)?.[1]
  assert.equal(path, new URL('/.well-known/oauth-protected-resource/v1/mcp', resource).href)
  const metadata = await fetch(path)
  z.object({
    resource: z.literal(resource),
    authorization_servers: z.tuple([z.literal(issuer)]),
    scopes_supported: z.tuple([z.literal(read)]),
  }).parse(await metadata.json())
  const config = await fetch(issuer + '/.well-known/oauth-authorization-server')
  const endpoints = z
    .object({
      issuer: z.literal(issuer),
      authorization_endpoint: z.literal(issuer + '/api/auth/oauth2/authorize'),
      token_endpoint: z.literal(issuer + '/api/auth/oauth2/token'),
      code_challenge_methods_supported: z.array(z.string()),
    })
    .parse(await config.json())
  assert(endpoints.code_challenge_methods_supported.includes('S256'))
  console.log('401 challenge, resource metadata, authorization server and S256 discovered')
  return endpoints
}

async function probe(identity: Awaited<ReturnType<typeof startIssuer>>) {
  const config = await discover()
  const verifier = random()
  const params = new URLSearchParams({
    client_id: identity.clientId,
    response_type: 'code',
    scope: scopes.join(' '),
    resource,
    state: random(),
    redirect_uri: callback,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  })
  const cdp = process.env['CDP_URL']
  const browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch()
  const context = await browser.newContext()
  let code
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    const atCallback = (url: URL) => url.origin + url.pathname === callback
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (atCallback(url)) return route.fulfill({ body: 'Authorization complete' })
      return url.origin === issuer ? route.continue() : route.abort()
    })
    await page.goto(config.authorization_endpoint + '?' + params.toString())
    await page.getByLabel('Email').fill(identity.email)
    await page.getByLabel('Password').fill(identity.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    const allow = page.getByRole('button', { name: 'Allow access' })
    await page.getByRole('button', { name: 'Deny' }).click()
    await page.waitForURL(atCallback)
    const denial = new URL(page.url()).searchParams
    assert(denial.get('state') === params.get('state'))
    assert(denial.get('error') === 'access_denied' && !denial.has('code'))
    console.log('Deny returned access_denied without an authorization code')
    const state = random()
    params.set('state', state)
    await page.goto(config.authorization_endpoint + '?' + params.toString())
    await allow.waitFor()
    const path = process.env['CONSENT_PNG']
    if (path) await page.screenshot({ path })
    await allow.click()
    await page.waitForURL(atCallback)
    const result = new URL(page.url()).searchParams
    assert(result.get('state') === state)
    assert(result.get('iss') === issuer)
    code = result.get('code')
    assert(code)
    console.log('Signed in, consent granted, state and issuer verified')
  } finally {
    await context.close()
    await browser.close()
  }
  const exchange = (fields: Record<string, string>) =>
    fetch(config.token_endpoint, {
      method: 'POST',
      body: new URLSearchParams({ client_id: identity.clientId, resource, ...fields }),
    })
  const grant = {
    grant_type: 'authorization_code',
    redirect_uri: callback,
    code,
    code_verifier: verifier,
  }
  const exchangeResponse = await exchange(grant)
  assert.equal(exchangeResponse.status, 200)
  const tokens = z.object({ access_token: z.string(), refresh_token: z.string() })
  const pair = tokens.parse(await exchangeResponse.json())
  const list = await rpc('tools/list', pair.access_token)
  assert.equal(list.status, 200)
  z.object({
    result: z.object({ tools: z.tuple([z.object({ name: z.literal('get_daily_log') })]) }),
  }).parse(await list.json())
  console.log('200 tools/list exposes only get_daily_log')
  const day = {
    date: z.iso.date().parse(process.env['OCT_DAY'] ?? '2026-10-26'),
    timeZone: 'America/New_York',
  }
  const log = await rpc('tools/call', pair.access_token, { name: 'get_daily_log', arguments: day })
  assert.equal(log.status, 200)
  const { result } = z
    .object({
      result: z.object({
        structuredContent: z.object({
          date: z.literal(day.date),
          totals: z.object({ water: z.number() }),
        }),
      }),
    })
    .parse(await log.json())
  console.log(
    '200 tools/call get_daily_log',
    day.date,
    'water',
    result.structuredContent.totals.water,
    'fl oz',
  )
  const write = await rpc('tools/call', pair.access_token, {
    name: 'log_water',
    arguments: { amount: 12 },
  })
  z.object({
    result: z.object({
      isError: z.literal(true),
      content: z.tuple([z.object({ text: z.literal('Insufficient scope') })]),
    }),
  }).parse(await write.json())
  assert.equal((await rpc('tools/list', pair.access_token + 'x')).status, 401)
  console.log('Write rejected for insufficient scope and altered bearer rejected with 401')
  const refreshed = await exchange({
    grant_type: 'refresh_token',
    refresh_token: pair.refresh_token,
  })
  assert.equal(refreshed.status, 200)
  const next = tokens.parse(await refreshed.json())
  assert(next.refresh_token !== pair.refresh_token)
  assert.equal((await rpc('tools/list', next.access_token)).status, 200)
  console.log('Refresh token rotated and next access token accepted')
  const replay = await exchange(grant)
  assert.equal(replay.status, 400)
  console.log('400 on authorization code replay')
}

const identity = await startIssuer()
try {
  const app = await startResource(identity.subject, identity.clientId)
  try {
    await probe(identity)
  } finally {
    await app.close()
  }
} finally {
  identity.server.close()
}
