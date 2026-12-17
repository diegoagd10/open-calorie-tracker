import { randomBytes, createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { registerReader } from '../src/auth/oauth/issuer.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { TEST_ENV } from './app.js'
import { claude, clientFixtures } from './oauth-clients.js'

const origin = 'https://oct.invalid'
const auth = '/api/auth/oauth2/authorize'
const resource = '/.well-known/oauth-protected-resource/mcp'
const issuer = '/.well-known/oauth-authorization-server/api/auth'
const token = '/api/auth/oauth2/token'
const revoke = '/api/auth/oauth2/revoke'
const key = () => randomBytes(32).toString('base64url')
const identity = { username: 'Owner', password: key() }
const query = () =>
  new URLSearchParams({
    client_id: claude.client_id,
    redirect_uri: claude.redirect_uris[0],
    scope: 'meals:read meals:append offline_access',
    response_type: 'code',
    state: key(),
    resource: origin + '/mcp',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(key()).digest('base64url'),
  })
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
}
const decode = (value: string) =>
  value.replaceAll(/&(?:amp|lt|gt|quot|#39);/g, (entity) => {
    const text = ENTITIES[entity.slice(1, -1)]
    if (!text) throw new Error('Unexpected HTML entity')
    return text
  })
const handoff = (html: string) => {
  const refresh = /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(html)?.[1]
  const link = /<a href="([^"]*)">/.exec(html)?.[1]
  if (!refresh || refresh !== link) throw new Error('Missing handoff')
  const target = decode(refresh)
  return { raw: refresh, target, url: new URL(target) }
}
const formAction = (value: unknown) => /form-action ([^;]+)/.exec(String(value))?.[1]

const boot = async (mode = 'append') => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-http-'))
  onTestFinished(async () => {
    vi.unstubAllEnvs()
    await rm(dir, { recursive: true, force: true })
  })
  const env = {
    ...TEST_ENV,
    DATABASE_URL: 'file:' + join(dir, 'oauth.db'),
    OCT_MCP_OAUTH: mode,
    OCT_PUBLIC_API_ORIGIN: origin,
    OCT_ISSUER_SECRET: key(),
    OCT_TOKEN_HASH_KEY: key(),
    OCT_READER_ID: 'oct_reader_' + key(),
    OCT_READER_SECRET: key(),
  }
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  const config = AppConfig.fromEnv(env)
  if (config.oauth) {
    const initial = await Database.connect(config.databaseUrl, config.webSecret)
    try {
      await seedUser(initial, identity)
      await registerReader(initial, config.oauth, config.oauth)
    } finally {
      initial.close()
    }
  }
  const profiles = clientFixtures()
  const app = await createApp({ oauth: { transport: profiles.fetch } })
  onTestFinished(() => app.close())
  await app.init()
  return { http: request(app.getHttpServer()), app, profiles }
}

describe('OAuth test bootstrap', () => {
  it('returns only configured discovery data and uses the same root resource alias', async () => {
    const { http } = await boot()
    const response = await http
      .get(resource)
      .set('Host', 'injected.invalid')
      .set('X-Forwarded-Host', 'injected.invalid')
      .expect(200)
    expect(response.body).toMatchObject({
      resource: origin + '/mcp',
      authorization_servers: [origin + '/api/auth'],
    })
    expect((await http.get(resource.slice(0, -4)).expect(200)).body).toEqual(response.body)
    expect((await http.get(issuer).expect(200)).body).toMatchObject({
      issuer: origin + '/api/auth',
      token_endpoint: origin + token,
    })
    expect(response.headers['cache-control']).toBe('no-store')
    for (const url of [
      issuer + '/',
      resource + '/',
      auth + '/',
      auth.toUpperCase(),
      '/api/auth/oauth2/register',
      '/api/auth/oauth2/introspect',
      '/api/auth/oauth2/consent',
      '/api/auth/get-session',
    ]) {
      await http.get(url).expect(404)
      await http.post(url).expect(404)
    }
  })

  it('rejects unexpected methods and duplicate, oversized or mislabelled parameters before SDK calls', async () => {
    const { http, profiles } = await boot()
    await http.post(resource).expect(405).expect('Allow', 'GET')
    await http.delete('/connect').expect(405).expect('Allow', 'GET, POST')
    await http.get(token).expect(405).expect('Allow', 'POST')
    await http.head(revoke).expect(405).expect('Allow', 'POST')
    await http.options(auth).expect(405).expect('Allow', 'GET')
    await http.get(auth + '?' + query() + '&%73tate=bad').expect(400)
    for (const endpoint of [token, revoke]) {
      await http.post(endpoint).type('form').send('client_id=a&client%5fid=b').expect(400)
      await http.post(endpoint).type('form').send('client_id=%ff').expect(400)
      await http.post(endpoint).send({ client_id: claude.client_id }).expect(415)
      await http.post(endpoint).type('form').set('Content-Encoding', 'gzip').send('a=b').expect(415)
      await http
        .post(endpoint)
        .type('form')
        .send('a=' + 'x'.repeat(17000))
        .expect(413)
      await http
        .post(endpoint + '?scope=bad')
        .type('form')
        .send('a=b')
        .expect(400)
      await http
        .post(endpoint)
        .set('Authorization', 'Basic ignored')
        .type('form')
        .send('a=b')
        .expect(401)
    }
    expect(profiles.requests).toHaveLength(0)
  })

  it('never exposes these surfaces while disabled', async () => {
    const { http } = await boot('off')
    for (const path of [resource, issuer, auth, '/connect', token, revoke]) {
      await http.get(path).expect(404)
      await http.post(path).type('form').send('a=b').expect(404)
    }
  })

  it('preserves state and issuer on a noninteractive failure and rejects crossed callback locally', async () => {
    const { http } = await boot()
    const params = query()
    params.set('prompt', 'none')
    const response = await http.get(auth + '?' + params).expect(303)
    const url = new URL(String(response.headers['location']))
    expect(url.origin + url.pathname).toBe(claude.redirect_uris[0])
    expect(url.searchParams.get('state') === params.get('state')).toBe(true)
    expect(url.searchParams.get('iss')).toBe(origin + '/api/auth')
    expect(url.searchParams.get('error')).toBe('login_required')
    expect(url.searchParams.has('code')).toBe(false)
    params.set('redirect_uri', 'https://other.invalid')
    const invalid = await http.get(auth + '?' + params).expect(400)
    expect(invalid.headers['location']).toBeUndefined()
  })
})

it('keeps browser confirmation tied to one intention, with clean redirects and no public session', async () => {
  const { http } = await boot()
  const begin = async () => {
    const params = query()
    const start = await http
      .get(auth + '?' + params)
      .expect(303)
      .expect('Location', '/connect')
    const cookies = start.headers['set-cookie']
    if (!Array.isArray(cookies) || cookies.length !== 1)
      throw new Error('Missing private browser intent')
    const [value] = cookies as string[]
    if (!value) throw new Error('Missing browser intent')
    for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
      expect(value.includes(attr)).toBe(true)
    const cookie = value.split(';')[0] ?? ''
    const view = await http
      .get('/connect')
      .set('Cookie', cookie)
      .expect(200)
      .expect('Referrer-Policy', 'same-origin')
      .expect('Cache-Control', 'no-store')
    const policy = String(view.headers['content-security-policy'])
    expect(policy).toContain("frame-ancestors 'none'")
    expect(formAction(policy)).toBe("'self'")
    expect(policy.includes(claude.redirect_uris[0])).toBe(false)
    expect(view.headers['pragma']).toBe('no-cache')
    const csrf = /name="csrf" value="([^"]+)"/.exec(view.text)?.[1]
    if (!csrf) throw new Error('Missing CSRF field')
    expect(view.text.includes('Claude')).toBe(true)
    expect(view.text.includes(params.get('state') ?? '')).toBe(false)
    return { params, cookie, csrf }
  }
  const a = await begin()
  const b = await begin()
  const cancel = (cookie: string, csrf: string, source = origin) =>
    http
      .post('/connect')
      .set('Origin', source)
      .set('Cookie', cookie)
      .type('form')
      .send({ decision: 'deny', csrf })
  await cancel(a.cookie, a.csrf, 'https://other.invalid').expect(400)
  await cancel(a.cookie, a.csrf, 'null').expect(400)
  await http
    .post('/connect')
    .set('Cookie', a.cookie)
    .type('form')
    .send({ decision: 'deny', csrf: a.csrf })
    .expect(400)
  await http.get('/connect?state=hidden').set('Cookie', a.cookie).expect(400)
  await http.get('/connect').expect(400)
  await cancel(b.cookie, a.csrf).expect(400)
  await cancel(a.cookie + '; ' + b.cookie, a.csrf).expect(400)
  const response = await cancel(b.cookie, b.csrf)
    .expect(200)
    .expect('Content-Type', 'text/html; charset=utf-8')
    .expect('Cache-Control', 'no-store')
    .expect('Pragma', 'no-cache')
    .expect('Referrer-Policy', 'no-referrer')
  expect(response.headers['location']).toBeUndefined()
  expect(formAction(response.headers['content-security-policy'])).toBe("'none'")
  expect(response.headers['set-cookie']).toEqual([
    '__Host-oct-connect=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
  ])
  const denied = handoff(response.text)
  const state = b.params.get('state')
  if (!state) throw new Error('Missing state')
  expect(denied.raw.includes('&amp;')).toBe(true)
  expect(response.text.includes('Returning to Claude…')).toBe(true)
  expect(response.text.includes('>Continue to Claude<')).toBe(true)
  expect(denied.target).toBe(
    claude.redirect_uris[0] +
      '?' +
      new URLSearchParams({
        error: 'access_denied',
        state,
        iss: origin + '/api/auth',
      }),
  )
  expect(denied.url.searchParams.get('error')).toBe('access_denied')
  expect(denied.url.searchParams.get('iss')).toBe(origin + '/api/auth')
  expect(denied.url.searchParams.get('state')).toBe(state)
  expect(denied.url.searchParams.has('code')).toBe(false)
  await cancel(b.cookie, b.csrf).expect(400)
  const bad = await http
    .post('/connect')
    .set('Origin', origin)
    .set('Cookie', a.cookie)
    .type('form')
    .send({ ...identity, password: key(), decision: 'allow', lifetime: '30d', csrf: a.csrf })
    .expect(401)
  expect(bad.text.includes(identity.password)).toBe(false)
  expect(bad.text.includes(identity.username)).toBe(false)
  expect(formAction(bad.headers['content-security-policy'])).toBe("'self'")
  expect(String(bad.headers['content-security-policy']).includes(claude.redirect_uris[0])).toBe(
    false,
  )
  await cancel(a.cookie, a.csrf).expect(400)
})

it('returns an HTML handoff when the owner allows the connection', async () => {
  const { http } = await boot()
  const params = query()
  const start = await http.get(auth + '?' + params).expect(303)
  const [cookie] = String(start.headers['set-cookie']).split(';')
  if (!cookie) throw new Error('Missing intent')
  const view = await http.get('/connect').set('Cookie', cookie).expect(200)
  expect(formAction(view.headers['content-security-policy'])).toBe("'self'")
  expect(String(view.headers['content-security-policy']).includes(claude.redirect_uris[0])).toBe(
    false,
  )
  const csrf = /name="csrf" value="([^"]+)"/.exec(view.text)?.[1]
  if (!csrf) throw new Error('Missing form')
  const response = await http
    .post('/connect')
    .set('Origin', origin)
    .set('Cookie', cookie)
    .type('form')
    .send({ ...identity, decision: 'allow', lifetime: '30d', csrf, offline: 'yes' })
    .expect(200)
    .expect('Content-Type', 'text/html; charset=utf-8')
    .expect('Cache-Control', 'no-store')
    .expect('Pragma', 'no-cache')
    .expect('Referrer-Policy', 'no-referrer')
  expect(response.headers['location']).toBeUndefined()
  expect(formAction(response.headers['content-security-policy'])).toBe("'none'")
  expect(response.headers['set-cookie']).toEqual([
    '__Host-oct-connect=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
  ])
  const allowed = handoff(response.text)
  const state = params.get('state')
  if (!state) throw new Error('Missing state')
  const code = allowed.url.searchParams.get('code')
  if (!code) throw new Error('Missing code')
  expect(allowed.raw.includes('&amp;state=')).toBe(true)
  expect(allowed.raw.includes('&amp;iss=')).toBe(true)
  expect(response.text.includes('Returning to Claude…')).toBe(true)
  expect(response.text.includes('>Continue to Claude<')).toBe(true)
  expect(allowed.url.searchParams.get('state')).toBe(state)
  expect(allowed.url.searchParams.get('iss')).toBe(origin + '/api/auth')
  expect([...allowed.url.searchParams.keys()].sort()).toEqual(['code', 'iss', 'state'])
  expect(allowed.target).toBe(allowed.url.href)
  expect(allowed.url.origin + allowed.url.pathname).toBe(claude.redirect_uris[0])
  await http
    .post('/connect')
    .set('Origin', origin)
    .set('Cookie', cookie)
    .type('form')
    .send({ ...identity, decision: 'allow', lifetime: '30d', csrf, offline: 'yes' })
    .expect(400)
})

it('resolves the same trusted proxy IP as login without accepting a forged earlier hop', async () => {
  const { http } = await boot('read')
  const address = '198.51.100.24'
  const params = query()
  params.set('scope', 'meals:read')
  const begin = await http.get(auth + '?' + params).expect(303)
  const cookies = begin.headers['set-cookie']
  if (!Array.isArray(cookies)) throw new Error('Missing intention')
  const cookie = String(cookies[0]).split(';')[0] ?? ''
  const view = await http.get('/connect').set('Cookie', cookie).expect(200)
  const csrf = /name="csrf" value="([^"]+)"/.exec(view.text)?.[1]
  if (!csrf) throw new Error('Missing form')
  const wrong = { ...identity, password: key() }
  for (let i = 0; i < 4; i++)
    await http.post('/v1/login').set('X-Forwarded-For', address).send(wrong).expect(401)
  await http
    .post('/connect')
    .set('Cookie', cookie)
    .set('Origin', origin)
    .set('X-Forwarded-For', '203.0.113.1, ' + address)
    .type('form')
    .send({ ...wrong, csrf, decision: 'allow', lifetime: '30d' })
    .expect(423)
  await http.post('/v1/login').set('X-Forwarded-For', address).send(identity).expect(423)
  await http.post('/v1/login').set('X-Forwarded-For', '203.0.113.1').send(identity).expect(200)
})

it('limits repeated requests by proxy IP and keeps malformed values out of errors and logs', async () => {
  const { http } = await boot()
  const sample = key()
  const printed = vi.spyOn(console, 'error')
  try {
    const response = await http
      .post(token)
      .type('form')
      .send('token=' + sample + '&token=duplicate')
      .expect(400)
    expect(response.text.includes(sample)).toBe(false)
    expect(printed.mock.calls.flat().some((value) => String(value).includes(sample))).toBe(false)
  } finally {
    printed.mockRestore()
  }
  const address = '198.51.100.91'
  for (let i = 0; i < 120; i++) await http.get(issuer).set('X-Forwarded-For', address).expect(200)
  await http
    .get(issuer)
    .set('X-Forwarded-For', '192.0.2.1, ' + address)
    .expect(429)
  await http.get(issuer).set('X-Forwarded-For', '192.0.2.1').expect(200)
})

it('denies body confusion and malformed percent-encoding before contacting either client', async () => {
  const { http, profiles } = await boot()
  await http.get(auth + '?=bad').expect(400)
  await http.get(auth + '?not-a-pair').expect(400)
  await http.get(auth + '?name=%xx').expect(400)
  await http.get(auth).set('Content-Type', 'text/plain').send('a=b').expect(400)
  await http.post(token).type('application/x-www-form-urlencoded').send(Buffer.of(0xff)).expect(400)
  expect(profiles.requests).toHaveLength(0)
})

it('requires at least one requested operation and rejects extra permissions', async () => {
  const { http } = await boot('granular')
  const params = query()
  params.set('scope', 'mcp:log_water offline_access')
  const start = await http.get(auth + '?' + params).expect(303)
  const [cookie] = String(start.headers['set-cookie']).split(';')
  if (!cookie) throw new Error('Missing intent')
  const view = await http.get('/connect').set('Cookie', cookie).expect(200)
  expect(view.text).toContain('Log water')
  expect(view.text).not.toContain('Read meals')
  const csrf = /name="csrf" value="([^"]+)"/.exec(view.text)?.[1]
  if (!csrf) throw new Error('Missing form')
  const submit = (choices: Record<string, string>) =>
    http
      .post('/connect')
      .set('Cookie', cookie)
      .set('Origin', origin)
      .type('form')
      .send({ ...identity, csrf, decision: 'allow', lifetime: '30d', ...choices })
  for (const choices of [{}, { offline: 'yes' }]) {
    const empty = await submit(choices).expect(400)
    expect(empty.text).toContain('Select at least one permission')
    expect(formAction(empty.headers['content-security-policy'])).toBe("'self'")
    expect(String(empty.headers['content-security-policy']).includes(claude.redirect_uris[0])).toBe(
      false,
    )
  }
  await submit({ 'mcp:get_weight_history': 'yes' }).expect(400)
})
