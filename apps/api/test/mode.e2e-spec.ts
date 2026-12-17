import { Test } from '@nestjs/testing'
import { sql } from 'drizzle-orm'
import { AppModule } from '../src/app.module.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { it, expect, onTestFinished, vi } from 'vite-plus/test'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { registerReader } from '../src/auth/oauth/issuer.js'
import { ConnectionStore } from '../src/auth/oauth/connections/store.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV, accessTokenFor, withBearer } from './app.js'
import { createConvertedApp } from './converted-web.js'
import { claude, chatgpt } from './oauth-clients.js'
import { grantFixture, issued } from './oauth-grant.js'

const key = () => randomBytes(32).toString('base64url')
const temporary = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-mode-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  return 'file:' + join(dir, 'isolated.db')
}

it.each(['off', 'read', 'append'])(
  'mounts the complete %s public route set through the normal API bootstrap',
  async (mode) => {
    const env = {
      ...TEST_ENV,
      DATABASE_URL: await temporary(),
      OCT_MCP_OAUTH: mode,
      OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
      OCT_ISSUER_SECRET: key(),
      OCT_TOKEN_HASH_KEY: key(),
      OCT_READER_ID: 'oct_reader_' + key(),
      OCT_READER_SECRET: key(),
    }
    const config = AppConfig.fromEnv(env)
    if (config.oauth) {
      const db = await Database.connect(config.databaseUrl, config.webSecret)
      try {
        await registerReader(db, config.oauth, config.oauth)
      } finally {
        db.close()
      }
    }
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
    onTestFinished(() => {
      vi.unstubAllEnvs()
    })
    const app = await createApp()
    onTestFinished(() => app.close())
    await app.init()
    const http = request(app.getHttpServer())
    const path = '/.well-known/oauth-protected-resource/mcp'
    if (mode === 'off') {
      await http.get(path).expect(404)
      await http.post('/mcp').expect(404)
      await http.get('/connect').expect(404)
      return
    }
    const scopes = mode === 'append' ? ['meals:read', 'meals:append'] : ['meals:read']
    expect((await http.get(path).expect(200)).body).toMatchObject({ scopes_supported: scopes })
    const challenge = await http.post('/mcp').expect(401)
    expect(challenge.headers['www-authenticate']).toContain('scope="' + scopes.join(' ') + '"')
    await http.get('/connect').expect(400)
    await http.get('/mcp').expect(405)
    await http.post('/api/auth/oauth2/register').expect(404)
    await http.post('/api/auth/oauth2/introspect').expect(404)
  },
)

it('retires previous write authority before read startup and never restores it on upgrade', async () => {
  const fixture = await grantFixture(await temporary())
  const config = fixture.config.oauth
  if (!config) throw new Error('Expected an enabled fixture')
  const read = ['meals:read', 'offline_access']
  const write = ['meals:read', 'meals:append', 'offline_access']
  let service = await fixture.open()
  onTestFinished(() => service.app.close())
  const writer = await issued(await service.exchange(await service.approve(claude, write)))
  const reader = await issued(await service.exchange(await service.approve(chatgpt, read)))
  const pending = await service.approve(chatgpt, write)
  const prompt = await service.consent.begin(
    new URLSearchParams({
      client_id: chatgpt.client_id,
      redirect_uri: chatgpt.redirect_uris[0],
      response_type: 'code',
      resource: config.origin + '/mcp',
      scope: write.join(' '),
      state: key(),
      code_challenge: key(),
      code_challenge_method: 'S256',
    }),
  )
  if (!('nonce' in prompt)) throw new Error('Missing pending browser request')
  const restart = async (mode: 'read' | 'append') => {
    await service.app.close()
    config.mode = mode
    service = await fixture.open()
  }
  await restart('read')
  expect(Boolean(await service.access.resolve(writer.access_token))).toBe(false)
  expect(Boolean(await service.access.resolve(reader.access_token))).toBe(true)
  await restart('append')
  expect(Boolean(await service.access.resolve(writer.access_token))).toBe(false)
  expect(Boolean(await service.access.resolve(reader.access_token))).toBe(true)
  expect((await service.exchange(pending)).status).toBe(400)
  await expect(service.consent.inspect(prompt.nonce)).rejects.toThrow()
  if (!writer.refresh_token) throw new Error('Expected refresh')
  expect((await service.renew(claude, writer.refresh_token)).status).toBe(400)
  const replacement = await issued(await service.exchange(await service.approve(claude, write)))
  expect(Boolean(await service.access.resolve(replacement.access_token))).toBe(true)
})

it('keeps owner removal available during shutdown and honors that removal on restart', async () => {
  const url = await temporary()
  const fixture = await grantFixture(url)
  const initial = await fixture.open()
  const scopes = ['meals:read', 'meals:append', 'offline_access']
  const writer = await issued(await initial.exchange(await initial.approve(claude, scopes)))
  const grant = await initial.access.resolve(writer.access_token)
  if (!grant) throw new Error('Expected delegated access')
  await initial.app.close()
  const off = AppConfig.fromEnv({
    ...TEST_ENV,
    DATABASE_URL: url,
    OCT_WEB_SECRET: fixture.config.webSecret,
    OCT_MCP_OAUTH: 'off',
  })
  const disabled = await createConvertedApp(off)
  try {
    const http = request(disabled.getHttpServer())
    const path = '/v1/settings/connections'
    const token = await accessTokenFor(
      disabled,
      fixture.credentials.username,
      fixture.credentials.password,
    )
    const reply = await withBearer(http.get(path), token).expect(200)
    expect(reply.body).toMatchObject({ enabled: false, connections: [{ client: 'Claude' }] })
    await withBearer(http.delete(path + '/' + grant.grantId), token).expect(204)
    await withBearer(http.get(path), token).expect(200, { enabled: false, connections: [] })
  } finally {
    await disabled.close()
  }
  const restarted = await fixture.open()
  try {
    expect(Boolean(await restarted.access.resolve(writer.access_token))).toBe(false)
  } finally {
    await restarted.app.close()
  }
})

it('keeps the API closed until it can retire a previous write connection', async () => {
  const fixture = await grantFixture(await temporary())
  const config = fixture.config.oauth
  if (!config) throw new Error('Expected an enabled fixture')
  const initial = await fixture.open()
  const code = await initial.approve(claude, ['meals:read', 'meals:append'])
  const writer = await issued(await initial.exchange(code))
  await initial.database.db
    .run(sql`CREATE TRIGGER pause_revoke BEFORE UPDATE OF revoked_at ON oauth_connections
   BEGIN SELECT RAISE(ABORT, 'private failure'); END`)
  await initial.app.close()
  config.mode = 'read'
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(fixture.config)
    .compile()
  try {
    await expect(module.init().then(() => undefined)).rejects.toThrow(
      'Cannot retire previous OAuth write permissions',
    )
    await module.get(Database).db.run(sql`DROP TRIGGER pause_revoke`)
  } finally {
    await module.close()
  }
  const recovered = await fixture.open()
  try {
    expect(Boolean(await recovered.access.resolve(writer.access_token))).toBe(false)
  } finally {
    await recovered.app.close()
  }
  config.mode = 'append'
  const reopened = await fixture.open()
  try {
    expect(Boolean(await reopened.access.resolve(writer.access_token))).toBe(false)
  } finally {
    await reopened.app.close()
  }
})

it('retires every batch of write requests and approvals without dropping read requests', async () => {
  const fixture = await grantFixture(await temporary())
  const config = fixture.config.oauth
  if (!config) throw new Error('Expected an enabled fixture')
  const initial = await fixture.open()
  const store = new ConnectionStore(initial.database)
  const request = (scopes: string[]) =>
    store.issueIntent({
      clientId: claude.client_id,
      query: new URLSearchParams({ scope: scopes.join(' ') }).toString(),
    })
  const pending = async (scopes: string[]) => {
    const nonce = await request(scopes)
    await store.consumeIntent(nonce)
    const approved = await store.approve({
      nonce,
      ownerId: initial.owner.userId,
      sub: key(),
      scopes,
    })
    if (!approved) throw new Error('Expected pending approval')
  }
  const write = ['meals:read', 'meals:append']
  const read = ['meals:read']
  try {
    await request(read)
    await pending(read)
    for (let i = 0; i < 101; i++) {
      await request(write)
      await pending(write)
    }
    expect(await initial.counts()).toMatchObject({ pending: 102 })
  } finally {
    await initial.app.close()
  }
  config.mode = 'read'
  const reopened = await fixture.open()
  try {
    expect(await reopened.counts()).toMatchObject({ pending: 1 })
    const requests = await reopened.database.db.all(sql`SELECT signed_query FROM oauth_intents`)
    expect(requests).toEqual([{ signed_query: 'scope=meals%3Aread' }])
    expect(await reopened.database.db.all(sql`SELECT scopes FROM oauth_pending`)).toEqual([
      { scopes: 'meals:read' },
    ])
  } finally {
    await reopened.app.close()
  }
})

it.each(['read', 'append'] as const)(
  'retires granular requests, codes and tokens on restart in %s mode',
  async (mode) => {
    const fixture = await grantFixture(await temporary(), 'granular')
    const config = fixture.config.oauth
    if (!config) throw new Error('Expected an enabled fixture')
    const scopes = ['mcp:get_weight_history', 'offline_access']
    let service = await fixture.open()
    onTestFinished(() => service.app.close())
    const granular = await issued(await service.exchange(await service.approve(claude, scopes)))
    const legacy = await issued(await service.exchange(await service.approve(chatgpt)))
    const pending = await service.approve(chatgpt, ['mcp:log_water'])
    const prompt = await service.consent.begin(
      new URLSearchParams({
        client_id: chatgpt.client_id,
        redirect_uri: chatgpt.redirect_uris[0],
        response_type: 'code',
        resource: config.origin + '/mcp',
        scope: scopes.join(' '),
        state: key(),
        code_challenge: key(),
        code_challenge_method: 'S256',
      }),
    )
    if (!('nonce' in prompt)) throw new Error('Missing pending browser request')
    for (const next of [mode, 'granular'] as const) {
      await service.app.close()
      config.mode = next
      service = await fixture.open()
      expect(await service.access.resolve(granular.access_token)).toBeNull()
      expect((await service.access.resolve(legacy.access_token))?.permissions).toEqual([
        'meals:read',
      ])
    }
    expect((await service.exchange(pending)).status).toBe(400)
    await expect(service.consent.inspect(prompt.nonce)).rejects.toThrow()
    if (!granular.refresh_token) throw new Error('Expected refresh')
    expect((await service.renew(claude, granular.refresh_token)).status).toBe(400)
  },
)

it('keeps existing grants unchanged when enabling granular access with a provisioned reader', async () => {
  const fixture = await grantFixture(await temporary(), 'append')
  const config = fixture.config.oauth
  if (!config) throw new Error('Expected an enabled fixture')
  const legacy = ['meals:read', 'meals:append']
  const initial = await fixture.open()
  const old = await issued(await initial.exchange(await initial.approve(claude, legacy)))
  await initial.app.close()
  config.mode = 'granular'
  const service = await fixture.open()
  onTestFinished(() => service.app.close())
  expect((await service.access.resolve(old.access_token))?.permissions).toEqual(legacy)
  const scopes = ['mcp:log_water', 'offline_access']
  const pair = await issued(await service.exchange(await service.approve(claude, scopes)))
  expect((await service.access.resolve(pair.access_token))?.permissions).toEqual(['mcp:log_water'])
  expect(await service.access.resolve(old.access_token)).toBeNull()
  if (!pair.refresh_token) throw new Error('Expected refresh')
  const upgrade = await issued(
    await service.renew(
      claude,
      pair.refresh_token,
      'mcp:log_water mcp:get_weight_history offline_access',
    ),
  )
  expect(upgrade.scope).toBe('mcp:log_water offline_access')
  expect((await service.access.resolve(upgrade.access_token))?.permissions).toEqual([
    'mcp:log_water',
  ])
})
