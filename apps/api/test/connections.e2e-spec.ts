import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OAuthAccess } from '../src/auth/oauth/access.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude, chatgpt } from './oauth-clients.js'
import request from 'supertest'
import { beforeEach, afterEach, describe, it, expect, onTestFinished } from 'vite-plus/test'
import { ConnectionStore } from '../src/auth/oauth/connections/store.js'
import { profiles } from '../src/auth/oauth/clients.js'
import { userIdSchema } from '../src/auth/policy/actors.js'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { createTestApp, accessTokenFor, withBearer, signAccessToken, type TestApp } from './app.js'

const url = '/v1/settings/connections'
const ownerId = userIdSchema.parse(1)
const [first, second] = profiles

describe('connection management while OAuth is off', () => {
  let app: TestApp
  let store: ConnectionStore
  let owner: string
  let other: string
  beforeEach(async () => {
    app = await createTestApp()
    const db = app.get(Database)
    store = new ConnectionStore(db)
    const password = randomUUID()
    for (const username of ['ana', 'bob']) await seedUser(db, { username, password })
    owner = await accessTokenFor(app, 'ana', password)
    other = await accessTokenFor(app, 'bob', password)
  })
  afterEach(() => app.close())
  const grant = async (clientId: string) => {
    const nonce = await store.issueIntent({ clientId, query: randomUUID() })
    const sub = randomUUID()
    await store.consumeIntent(nonce)
    const grantId = await store.approve({ nonce, ownerId, sub, scopes: ['meals:read'] })
    if (!grantId || !(await store.activate(clientId, sub))) throw new Error('Failed activation')
    return { clientId, sub, grantId }
  }
  const list = (session: string | null) =>
    withBearer(request(app.getHttpServer()).get(url), session)
  const remove = (session: string | null, id: string) =>
    withBearer(request(app.getHttpServer()).delete(url + '/' + encodeURIComponent(id)), session)

  it('keeps the other client, handles duplicate removal and protects replacement grants', async () => {
    const old = await grant(first.id)
    const retained = await grant(second.id)
    const replacement = await grant(first.id)
    await remove(owner, old.grantId).expect(204)
    const response = await list(owner).expect(200).expect('Cache-Control', 'no-store')
    expect(response.body).toMatchObject({ enabled: false })
    expect((response.body as { connections: unknown[] }).connections).toHaveLength(2)
    await remove(owner, replacement.grantId).expect(204)
    await remove(owner, replacement.grantId).expect(204)
    expect(await store.current(first.id, replacement.sub)).toBeNull()
    expect(await store.current(second.id, retained.sub)).toMatchObject(retained)
    expect((await list(owner).expect(200)).body).toMatchObject({
      enabled: false,
      connections: [{ grantId: retained.grantId, client: second.name }],
    })
  })

  it('requires a web session and prevents another owner from seeing or removing a grant', async () => {
    const active = await grant(first.id)
    await list(null).expect(401)
    await remove(null, active.grantId).expect(401)
    const key = await signAccessToken({ scope: 'water-entries:read' })
    await list(key).expect(403)
    await remove(key, active.grantId).expect(403)
    await list(other).expect(200, { enabled: false, editable: false, connections: [] })
    await remove(other, active.grantId).expect(204)
    await remove(owner, first.id).expect(400)
    expect(await store.current(first.id, active.sub)).toMatchObject(active)
  })
})

it('keeps an independently approved client usable after Settings disconnects one client twice', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-settings-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'owner.db'))
  const { app, connect, renew } = await fixture.openHttp()
  const http = request(app.getHttpServer())
  onTestFinished(() => app.close())
  const access = app.get(OAuthAccess)
  const owner = await accessTokenFor(
    app,
    fixture.credentials.username,
    fixture.credentials.password,
  )
  await withBearer(http.get(url), owner).expect(200, {
    enabled: true,
    editable: false,
    connections: [],
  })
  const removed = await connect(claude)
  const retained = await connect(chatgpt)
  const response = await withBearer(http.get(url), owner).expect(200)
  const items = (response.body as { connections: { client: string; grantId: string }[] })
    .connections
  expect(items.map((item) => item.client).sort()).toEqual(['ChatGPT', 'Claude'])
  const id = items.find((item) => item.client === 'Claude')?.grantId
  if (!id || !retained.refresh_token) throw new Error('Expected a renewable connection')
  expect(Boolean(await access.resolve(removed.access_token))).toBe(true)
  await withBearer(http.get(url), removed.access_token).expect(401)
  await withBearer(http.delete(url + '/' + id), removed.access_token).expect(401)
  for (let i = 0; i < 2; i++) await withBearer(http.delete(url + '/' + id), owner).expect(204)
  expect(Boolean(await access.resolve(removed.access_token))).toBe(false)
  expect(Boolean(await access.resolve(retained.access_token))).toBe(true)
  const renewed = await renew(chatgpt, retained.refresh_token)
  expect(Boolean(await access.resolve(renewed.access_token))).toBe(true)
})
