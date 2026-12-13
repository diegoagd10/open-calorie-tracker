import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { chromium } from 'playwright'
import { z } from 'zod'
import { callback, launch, origin, resource, scope } from './server.ts'

const rpc = (method: string, token?: string, params = {}) =>
  fetch(resource, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })

const { close, clientId } = await launch()
const browser = await chromium.launch()
try {
  const challenge = await rpc('tools/list')
  assert.equal(challenge.status, 401)
  const metadata = challenge.headers
    .get('www-authenticate')
    ?.match(/resource_metadata="([^"]+)"/)?.[1]
  assert.ok(metadata && metadata.startsWith(origin + '/.well-known/'))
  const info = z
    .object({
      resource: z.literal(resource),
      authorization_servers: z.tuple([z.string()]),
      scopes_supported: z.tuple([z.literal('daily-log:read')]),
    })
    .parse(await (await fetch(metadata)).json())
  const issuer = new URL(info.authorization_servers[0])
  assert.equal(issuer.origin, origin)
  const config = z
    .object({
      authorization_endpoint: z.string(),
      token_endpoint: z.string(),
      code_challenge_methods_supported: z.array(z.string()),
    })
    .parse(
      await (
        await fetch(origin + '/.well-known/oauth-authorization-server' + issuer.pathname)
      ).json(),
    )
  assert.ok(config.code_challenge_methods_supported.includes('S256'))
  console.log('401 challenge, protected resource, issuer discovery, PKCE S256')
  assert.equal((await rpc('tools/list', 'invalid')).status, 401)
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)

  const grant = async (approve: boolean) => {
    const verifier = randomBytes(32).toString('base64url')
    const state = crypto.randomUUID()
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callback,
      response_type: 'code',
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      scope,
      resource,
      state,
    })
    await page.goto(config.authorization_endpoint + '?' + params.toString())
    if (!approve) {
      await page.getByLabel('Username').fill('ana')
      await page.getByLabel('Password').fill('correct-horse-battery-staple')
      await page.getByRole('button', { name: 'Sign in' }).click()
    }
    const allow = page.getByRole('button', { name: 'Allow access' })
    await allow.waitFor()
    const capture = process.env['CONSENT_PNG']
    if (capture && approve) await page.screenshot({ path: capture })
    const returned = page.waitForRequest((request) => request.url().startsWith(callback + '?'))
    await (approve ? allow : page.getByRole('button', { name: 'Deny' })).click()
    const redirect = new URL((await returned).url())
    await page.waitForURL(callback)
    assert.equal(redirect.searchParams.get('state'), state)
    if (!approve) {
      assert.equal(redirect.searchParams.get('error'), 'access_denied')
      assert.ok(!redirect.searchParams.has('code'))
      console.log('Consent denied, no code issued')
      return
    }
    const code = redirect.searchParams.get('code')
    assert.ok(code)
    return {
      code,
      code_verifier: verifier,
      redirect_uri: callback,
      grant_type: 'authorization_code',
    }
  }
  await grant(false)
  const approved = await grant(true)
  assert.ok(approved)
  console.log('OCT login, consent, callback and state')
  const exchange = async (fields: Record<string, string>) => {
    const res = await fetch(config.token_endpoint, {
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, resource, ...fields }),
    })

    assert.equal(res.status, 200)
    return z
      .object({
        access_token: z.string(),
        refresh_token: z.string(),
        token_type: z.literal('Bearer'),
      })
      .parse(await res.json())
  }
  const tokens = await exchange(approved)
  const token = tokens.access_token
  const initialized = await rpc('initialize', token, {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'daily-log-reader', version: '1' },
  })
  z.object({
    result: z.object({ serverInfo: z.object({ name: z.literal('open-calorie-tracker') }) }),
  }).parse(await initialized.json())
  console.log('Bearer initialized open-calorie-tracker')
  const listed = await rpc('tools/list', token)
  z.object({
    result: z.object({ tools: z.tuple([z.object({ name: z.literal('get_daily_log') })]) }),
  }).parse(await listed.json())
  const timeZone = 'America/New_York'
  const date =
    process.env['OCT_DAY'] ?? new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
  const result = await rpc('tools/call', token, {
    name: 'get_daily_log',
    arguments: { date, timeZone },
  })
  const log = z
    .object({
      result: z.object({
        structuredContent: z.object({
          date: z.literal(date),
          totals: z.object({ water: z.number() }),
        }),
      }),
    })
    .parse(await result.json()).result.structuredContent
  console.log('tools/list only get_daily_log, tools/call returned the requested day', log)
  const write = await rpc('tools/call', token, { name: 'log_water', arguments: { amount: 8 } })
  z.object({
    result: z.object({
      isError: z.literal(true),
      content: z.tuple([z.object({ text: z.literal('Insufficient scope') })]),
    }),
  }).parse(await write.json())
  console.log('Write denied by McpService')
  const refreshed = await exchange({
    grant_type: 'refresh_token',
    refresh_token: tokens.refresh_token,
  })
  assert.ok(refreshed.refresh_token !== tokens.refresh_token)
  assert.equal((await rpc('tools/list', refreshed.access_token)).status, 200)
  console.log('Refresh rotated and renewed bearer accepted')
} finally {
  await browser.close()
  await close()
}
