import { getAuthTables } from 'better-auth/db'
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core'
import { issuerSchema } from '../src/auth/oauth/schema.js'
import { randomBytes } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, rename, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import request from 'supertest'
import { describe, expect, it, onTestFinished } from 'vite-plus/test'
import { issuerHasher } from '../src/auth/oauth/issuer.js'
import { issuerReader } from '../src/auth/oauth/reader.js'
import { OAuthRuntime } from '../src/auth/oauth/runtime.js'
import { provisionReader } from '../src/auth/oauth/provision.js'
import { AppConfig } from '../src/config/config.js'
import { readerCredentials } from '../src/config/oauth.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV } from './app.js'
import { createConvertedApp } from './converted-web.js'

const key = () => randomBytes(32).toString('base64url')
const setup = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-reader-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'reader.json')
  const env = {
    ...TEST_ENV,
    DATABASE_URL: 'file:' + join(dir, 'fixture.db'),
    OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
    OCT_ISSUER_SECRET: key(),
    OCT_TOKEN_HASH_KEY: key(),
    OCT_READER_FILE: file,
  }
  const connect = () => Database.connect(env.DATABASE_URL, env.OCT_WEB_SECRET)
  const provision = () => provisionReader(env)
  const config = async () => {
    const credentials = readerCredentials.parse(JSON.parse(await readFile(file, 'utf8')))
    return AppConfig.fromEnv({
      ...env,
      OCT_MCP_OAUTH: 'read',
      OCT_READER_ID: credentials.readerId,
      OCT_READER_SECRET: credentials.readerSecret,
    })
  }
  const start = async () => {
    const app = await createConvertedApp(await config())
    onTestFinished(() => app.close())
    const runtime = app.get(OAuthRuntime).active
    if (!runtime) throw new Error('Expected an active issuer')
    return { app, ...runtime }
  }
  return { dir, file, env, provision, connect, start }
}

describe('offline reader recovery', () => {
  it.each(['before', 'after'])(
    'recovers a pending credential %s SDK registration',
    async (phase) => {
      const fixture = await setup()
      await fixture.provision()
      const bytes = await readFile(fixture.file)
      const pending = fixture.file + '.pending'
      await mkdir(pending, { mode: 0o700 })
      await rename(fixture.file, join(pending, 'credentials.json'))
      if (phase === 'before') {
        const db = await fixture.connect()
        await db.db.run(sql`DELETE FROM issuer_oauth_client`)
        db.close()
      }
      await fixture.provision()
      await fixture.provision()
      expect((await readFile(fixture.file)).equals(bytes)).toBe(true)
      const { app, config } = await fixture.start()
      const store = app.get(Database)
      const clients = await store.db.query.issuerOauthClient.findMany()
      const reader = clients.find((client) => client.clientId === config.readerId)
      expect(clients.map((client) => client.clientId).sort()).toEqual(
        ['grok-bot', config.readerId].sort(),
      )
      expect(Boolean(reader?.clientSecret) && reader?.clientSecret !== config.readerSecret).toBe(
        true,
      )
      expect(reader?.scopes).toBe('["meals:read"]')
    },
  )
  it.each(['disabled', 'forgotten', 'unlinked', 'wrong-resource', 'extra-resource'])(
    'does not repair or reactivate a %s reader',
    async (cause) => {
      const fixture = await setup()
      await fixture.provision()
      const bytes = await readFile(fixture.file)
      const db = await fixture.connect()
      if (cause === 'disabled') await db.db.run(sql`UPDATE issuer_oauth_client SET disabled=1`)
      if (cause === 'forgotten') await db.db.run(sql`DELETE FROM issuer_oauth_client`)
      if (cause === 'unlinked') await db.db.run(sql`DELETE FROM issuer_oauth_client_resource`)
      if (cause === 'extra-resource' || cause === 'wrong-resource') {
        await db.db.run(
          sql`INSERT INTO issuer_oauth_resource(id,identifier,name) VALUES ('r','https://other.invalid/mcp','Unexpected')`,
        )
        await db.db.run(
          sql`INSERT INTO issuer_oauth_client_resource(id,clientId,resourceId) SELECT 'l',clientId,'https://other.invalid/mcp' FROM issuer_oauth_client`,
        )
        if (cause === 'wrong-resource')
          await db.db.run(sql`DELETE FROM issuer_oauth_client_resource WHERE id<>'l'`)
      }
      db.close()
      await expect(fixture.provision()).rejects.toThrow('OAuth reader provisioning failed')
      expect((await readFile(fixture.file)).equals(bytes)).toBe(true)
    },
  )
  it('refuses exposed, linked or absent deployment state', async () => {
    const fixture = await setup()
    await expect(provisionReader({ ...fixture.env, OCT_READER_FILE: '' })).rejects.toThrow()
    await chmod(fixture.dir, 0o755)
    await expect(fixture.provision()).rejects.toThrow()
    await chmod(fixture.dir, 0o700)
    await fixture.provision()
    await chmod(fixture.file, 0o644)
    await expect(fixture.provision()).rejects.toThrow()
    await chmod(fixture.file, 0o600)
    await rename(fixture.file, fixture.file + '.other')
    await symlink(fixture.file + '.other', fixture.file)
    await expect(fixture.provision()).rejects.toThrow()
  })
})

describe('private OAuth issuer', () => {
  it('maps each registered SDK model and lookup to the private Drizzle projection', async () => {
    const fixture = await setup()
    await fixture.provision()
    const { issuer } = await fixture.start()
    const models = getAuthTables(issuer.options)
    const projection: Record<string, SQLiteTable> = issuerSchema
    for (const [model, spec] of Object.entries(models)) {
      const table = projection[model]
      if (!table) throw new Error('Missing private model ' + model)
      const { name, columns, indexes, foreignKeys } = getTableConfig(table)
      expect(name).toMatch(/^issuer_/)
      expect(columns.map((c) => c.name).sort(), model).toEqual(
        ['id', ...Object.keys(spec.fields)].sort(),
      )
      for (const [field, definition] of Object.entries(spec.fields)) {
        const column = columns.find((c) => c.name === field)
        if (definition.unique) expect(column?.isUnique, model + '.' + field).toBe(true)
        if (definition.index)
          expect(
            indexes.some(({ config }) => config.columns[0] === column),
            model + '.' + field,
          ).toBe(true)
      }
      for (const key of foreignKeys) {
        expect(getTableConfig(key.reference().foreignTable).name).toMatch(/^issuer_/)
      }
    }
  })

  it('keeps credential setup and introspection inaccessible over HTTP', async () => {
    const fixture = await setup()
    await fixture.provision()
    const { app, issuer, config } = await fixture.start()
    const http = request(app.getHttpServer())
    for (const path of ['register', 'introspect', 'client', 'clients', 'client/rotate-keys']) {
      await http
        .post('/api/auth/oauth2/' + path)
        .send({})
        .expect(404)
    }
    await http.get('/api/auth/get-session').expect(404)
    await http.post('/api/auth/sign-up/email').send({}).expect(404)
    const target = config.origin + '/api/auth/oauth2/authorize'
    const params = new URLSearchParams({
      client_id: config.readerId,
      response_type: 'code',
      redirect_uri: 'https://oct.invalid/reader',
      scope: 'meals:read',
    })
    for (const req of [
      new Request(target + '?' + params.toString()),
      new Request(target, { method: 'POST', body: params }),
    ]) {
      const response = await issuer.handler(req)
      expect(response.status).toBe(400)
      expect(response.headers.has('location')).toBe(false)
    }
  })

  it('introspects only active opaque access for the exact MCP resource after restarting', async () => {
    const fixture = await setup()
    await fixture.provision()
    const { app, issuer, config } = await fixture.start()
    const { adapter, internalAdapter } = await issuer.$context
    const hash = issuerHasher(config)
    const sub = (
      await internalAdapter.createUser(
        { name: 'subject', email: key() + '@oct.invalid', emailVerified: false },
        { method: 'admin' },
      )
    ).id
    const clientId = key()
    await adapter.create({
      model: 'oauthClient',
      data: {
        clientId,
        redirectUris: ['https://client.invalid/return'],
        tokenEndpointAuthMethod: 'none',
        disabled: false,
      },
    })
    const access = key()
    const refresh = key()
    const resource = config.origin + '/mcp'
    const base = {
      userId: sub,
      clientId,
      scopes: ['meals:read'],
      resources: [resource],
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    }
    await adapter.create({
      model: 'oauthAccessToken',
      data: { ...base, token: hash(access, 'access_token') },
    })
    await adapter.create({
      model: 'oauthRefreshToken',
      data: { ...base, token: hash(refresh, 'refresh_token') },
    })
    const wrong = key()
    await adapter.create({
      model: 'oauthAccessToken',
      data: {
        ...base,
        token: hash(wrong, 'access_token'),
        resources: ['https://other.invalid/mcp'],
      },
    })
    const expired = key()
    await adapter.create({
      model: 'oauthAccessToken',
      data: {
        ...base,
        token: hash(expired, 'access_token'),
        expiresAt: new Date(Date.now() - 1000),
      },
    })
    const hashes = ['access_token', 'refresh_token', 'authorization_code'].map((type) =>
      hash(access, type),
    )
    expect(new Set(hashes).size).toBe(3)
    expect(hashes.includes(access)).toBe(false)
    expect(
      hash(access, 'access_token') !==
        issuerHasher({ ...config, tokenHashKey: key() })(access, 'access_token'),
    ).toBe(true)
    await app.close()
    const restarted = await fixture.start()
    const token = await restarted.reader.introspect(access)
    expect(token.active).toBe(true)
    if (!token.active) throw new Error('Expected active token')
    expect(token.aud).toBe(resource)
    expect(token.iss).toBe(config.origin + '/api/auth')
    expect(token.client_id === clientId && token.sub === sub).toBe(true)
    expect(token.token_type).toBe('Bearer')
    expect(token.scope).toBe('meals:read')
    for (const rejected of [refresh, wrong, expired, key(), '', 'Bearer ' + access]) {
      expect((await restarted.reader.introspect(rejected)).active).toBe(false)
    }
    const broken = issuerReader(restarted.issuer, { ...config, readerSecret: key() })
    await expect(broken.introspect(access)).rejects.toThrow('OAuth reader unavailable')
    const database = restarted.app.get(Database)
    await expect(broken.verify(database)).rejects.toThrow('OAuth reader unavailable')
    expect((await database.db.query.users.findMany()).length).toBe(0)
    await database.db.run(sql`DELETE FROM issuer_oauth_access_token`)
    expect((await restarted.reader.introspect(access)).active).toBe(false)
  })
})
