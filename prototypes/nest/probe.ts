import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  lstatSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { z } from 'zod'
import { callback, origin, resource, scope } from './server.ts'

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

const target = process.env['OCT_PROBE_DIR']
const dir = target ?? mkdtempSync(join(tmpdir(), 'oct-embedded-'))
assert.ok(isAbsolute(dir))
if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 })
const stat = lstatSync(dir)
assert.ok(
  stat.isDirectory() &&
    stat.uid === process.getuid?.() &&
    !(stat.mode & 0o077) &&
    !readdirSync(dir).length,
  'Use an empty private probe directory',
)
const file = join(dir, 'tracker.db')
const fixture = process.env['OCT_PROBE_DB']
if (fixture) {
  copyFileSync(fixture, file)
  chmodSync(file, 0o600)
}
const credentials = { username: 'ana', password: 'correct-horse-battery-staple' }
async function start() {
  const child = fork(new URL('./server.ts', import.meta.url), [], {
    execArgv: [],
    env: {
      NODE_ENV: 'test',
      OCT_DATA_DIR: dir,
      OCT_NEW_USERNAME: credentials.username,
      OCT_NEW_PASSWORD: credentials.password,
    },
  })
  const stopped = once(child, 'exit')
  const events: unknown[] = await Promise.race([once(child, 'message'), stopped])
  const { clientId } = z.object({ clientId: z.string() }).parse(events[0])
  return {
    clientId,
    stop: async () => {
      child.kill()
      await stopped
    },
  }
}
function snapshot() {
  using db = new DatabaseSync(file, { readOnly: true })
  const tables = [
    'api_keys',
    'users',
    'user',
    'account',
    'octBinding',
    'oauthClient',
    'session',
    'jwks',
    'oauthConsent',
    'oauthRefreshToken',
  ]
  const counts = Object.fromEntries(
    tables.map((table) => [table, db.prepare('SELECT COUNT(*) AS n FROM ' + table).get()?.['n']]),
  )
  assert.ok(
    tables.every((table) => counts[table] === 1),
    'Expected one persisted row per entity',
  )
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  console.log('SQLite rows', counts)
}
const jwks = async () => JSON.stringify(await (await fetch(origin + '/api/auth/jwks')).json())
let server = await start()
const clientId = server.clientId
try {
  await using browser = await chromium.launch()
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

  const grant = async (action: 'allow' | 'deny' | 'resume') => {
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
      ...(action === 'resume' ? { prompt: 'none' } : {}),
    })
    const returned = page.waitForRequest((request) => request.url().startsWith(callback + '?'))
    await page.goto(config.authorization_endpoint + '?' + params.toString())
    if (action === 'deny') {
      await page.getByLabel('Username').fill(credentials.username)
      await page.getByLabel('Password').fill(credentials.password)
      await page.getByRole('button', { name: 'Sign in' }).click()
    }
    if (action !== 'resume') {
      const allow = page.getByRole('button', { name: 'Allow access' })
      await allow.waitFor()
      const capture = process.env['CONSENT_PNG']
      if (capture && action === 'allow') await page.screenshot({ path: capture })
      await (action === 'allow' ? allow : page.getByRole('button', { name: 'Deny' })).click()
    }
    const redirect = new URL((await returned).url())
    await page.waitForURL(callback)
    assert.equal(redirect.searchParams.get('state'), state)
    if (action === 'deny') {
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
  await grant('deny')
  const login = await fetch(origin + '/v1/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials),
  })
  const { accessToken } = z.object({ accessToken: z.string() }).parse(await login.json())
  const apiKeys = origin + '/v1/settings/api-keys'
  const authorization = 'Bearer ' + accessToken
  const apiKey = z.object({ key: z.string() })
  const created = await fetch(apiKeys, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Restart proof', expiresIn: '30d' }),
  })
  const { key } = apiKey.parse(await created.json())
  const approved = await grant('allow')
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
  const keys = await jwks()
  await server.stop()
  snapshot()
  server = await start()
  assert.ok(server.clientId === clientId)
  assert.ok((await jwks()) === keys)
  const keysAfter = await fetch(apiKeys, { headers: { authorization } })
  const restored = z.array(apiKey).parse(await keysAfter.json())
  assert.ok(restored.some((item) => item.key === key))
  assert.equal((await rpc('tools/list', key)).status, 200)
  console.log('The original tracker JWT and encrypted API key still work')
  await grant('resume')
  console.log(
    'Fresh process reused the OAuth client, signing keys, session and consent without prompting',
  )
  assert.equal((await rpc('tools/list', 'invalid')).status, 401)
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
  await server.stop()
  if (!target) rmSync(dir, { recursive: true, force: true })
}
