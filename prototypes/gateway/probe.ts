import assert from 'node:assert/strict'
import { fork, spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempDisposableSync, readdirSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { chromium } from 'playwright'
import { z } from 'zod'
import { resource, callback, origin } from './identity.ts'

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

using scratch = mkdtempDisposableSync(join(tmpdir(), 'oct-gateway-'))
const directory = resolve(process.env['OCT_PROBE_DIR'] ?? scratch.path)
mkdirSync(directory, { mode: 0o700, recursive: true })
assert.equal(readdirSync(directory).length, 0, 'Use an empty OCT_PROBE_DIR')
const start = join(import.meta.dirname, 'start.ts')
const secret = randomBytes(32).toString('hex')

function records() {
  using db = new DatabaseSync(join(directory, 'gateway.db'), { readOnly: true })
  const tables = [
    'user',
    'account',
    'oauthClient',
    'oauthConsent',
    'session',
    'jwks',
    'oauthRefreshToken',
  ]
  const rows = tables.map(
    (table) => [table, db.prepare(`SELECT id FROM ${table} ORDER BY id`).all()] as const,
  )
  for (const [table, entries] of rows) assert.equal(entries.length, 1, table)
  console.log(
    'Persisted rows',
    Object.fromEntries(rows.map(([table, entries]) => [table, entries.length])),
  )
  return rows
}

async function boot(env: NodeJS.ProcessEnv) {
  const child = fork(start, [String(apiPort)], { env })
  const exited = once(child, 'exit')
  const message = await Promise.race([once(child, 'message'), exited])
  const { clientId } = z.object({ clientId: z.string() }).parse(message[0])
  return {
    clientId,
    async stop() {
      if (!child.killed) child.kill()
      await exited
      assert.equal(child.exitCode, 0)
    },
  }
}

async function authorize(clientId: string, restart: () => Promise<void>) {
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
  const cdp = process.env['CDP_URL']
  const browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch()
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
  async function signInAndDecline() {
    await page.goto(config.authorization_endpoint + '?' + query.toString())
    await page.getByLabel('Gateway password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForURL(callback + '?*')
    const denied = new URL(page.url()).searchParams
    assert.equal(denied.get('error'), 'access_denied')
    assert.equal(denied.get('state'), query.get('state'))
    assert(!denied.has('code'))
  }
  try {
    await signInAndDecline()
    console.log('Consent denied. No code returned')
    const wrong = await exchange({
      ...(await approve()),
      code_verifier: randomBytes(32).toString('base64url'),
    })
    assert.equal(wrong.status, 400)
    console.log('Wrong PKCE verifier rejected')
    const used = await approve()
    assert.equal((await exchange(used)).status, 200)
    assert.equal((await exchange(used)).status, 400)
    console.log('Code replay rejected')
    const grant = await approve()
    const response = await exchange(grant)
    assert.equal(response.status, 200)
    const tokens = z
      .object({ access_token: z.string(), refresh_token: z.string() })
      .parse(await response.json())
    console.log('Browser login, consent and PKCE exchange passed')
    const jwks = async () => {
      const reply = await fetch(issuer.href + '/jwks')
      assert.equal(reply.status, 200)
      const data = await reply.text()
      z.object({ keys: z.array(z.object({ kid: z.string() })).min(1) }).parse(JSON.parse(data))
      return data
    }
    const keys = await jwks()
    await restart()
    assert((await jwks()) === keys, 'JWKS changed')
    assert.equal((await rpc(resource, tools, tokens.access_token)).status, 200)
    console.log('Client ID, signing keys and previous access token survived process restart')
    query.set('state', randomUUID())
    query.set('prompt', 'none')
    await page.goto(config.authorization_endpoint + '?' + query.toString())
    await page.waitForURL(callback + '?*')
    const silent = new URL(page.url()).searchParams
    assert.equal(silent.get('state'), query.get('state'))
    assert(silent.get('code'), 'No silent authorization with saved session and consent')
    console.log('Session and consent reused without login or prompt')
    await page.context().clearCookies()
    query.set('prompt', 'consent')
    query.set('state', randomUUID())
    await signInAndDecline()
    console.log('Fresh sign-in after restart passed and consent refusal still works')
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
    return rotated.access_token
  } finally {
    await page.context().close()
    await browser.close()
  }
}

async function exercise(key: string, expected: unknown) {
  const env = {
    ...process.env,
    OCT_DATA_DIR: directory,
    OCT_API_KEY: key,
    GATEWAY_PASSWORD: password,
    BETTER_AUTH_SECRET: secret,
  }
  let instance = await boot(env)
  try {
    const token = await authorize(instance.clientId, async () => {
      const initial = instance.clientId
      await instance.stop()
      const before = records()
      for (const changed of [{ OCT_API_KEY: key + 'x' }, { BETTER_AUTH_SECRET: secret + 'x' }]) {
        const mismatch = spawnSync(process.execPath, [start, String(apiPort)], {
          env: { ...env, ...changed },
          encoding: 'utf8',
          timeout: 5000,
        })
        assert.equal(mismatch.status, 1)
        assert(mismatch.stderr.includes('Gateway binding mismatch'))
      }
      console.log('Changed upstream key and changed signing secret refused')
      instance = await boot(env)
      assert(instance.clientId === initial)
      assert(isDeepStrictEqual(before, records()), 'Database IDs changed')
    })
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
    using db = new DatabaseSync(join(directory, 'gateway.db'), { readOnly: true })
    const active = db
      .prepare('SELECT count(*) AS n FROM oauthRefreshToken WHERE revoked IS NULL')
      .get()
    assert.equal(active?.['n'], 1)
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.['integrity_check'], 'ok')
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
    console.log('SQLite integrity and foreign keys OK, one active refresh token')
  } finally {
    await instance.stop()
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
