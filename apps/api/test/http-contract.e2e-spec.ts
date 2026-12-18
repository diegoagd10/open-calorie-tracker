import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import { oauthHttpEndpoints } from '../src/auth/oauth/http/router.js'
import { HealthController } from '../src/health/health.controller.js'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { WaterEntriesService } from '../src/water-entries/water-entries.service.js'
import { FoodEntriesService } from '../src/food-entries/food-entries.service.js'
import request from 'supertest'
import { expect, it, onTestFinished, vi } from 'vite-plus/test'
import { accessTokenFor, createTestApp, withBearer } from './app.js'
import { httpContract } from './http-contract.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude } from './oauth-clients.js'
import { fakeOpenFoodFacts, NUTELLA_BARCODE, NUTELLA_PRODUCT } from './open-food-facts.js'

it('every Nest route has an asserted HTTP contract and writes have readbacks', async () => {
  const app = await createTestApp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const covered = new Set<string>()
  const { check, complete } = httpContract(app, covered)
  const username = 'ana'
  const password = 'correct-horse-battery-staple'
  const session = (body: Record<string, unknown>) =>
    withBearer(http.get('/v1/session'), String(body['accessToken']))
  const authenticated = { state: 'authenticated' }
  const login = { accessToken: expect.any(String) as unknown }
  await check(http.get('/v1/health'), 200, { status: 'ok' })
  await check(http.get('/v1/setup'), 200, { needsSetup: true })
  await check(
    http.post('/v1/register').send({ username, password, confirmPassword: password }),
    201,
    login,
    (b) => [session(b), authenticated],
  )
  const auth = await check(http.post('/v1/login').send({ username, password }), 200, login, (b) => [
    session(b),
    authenticated,
  ])
  const owner = (req: request.Test) => withBearer(req, String(auth['accessToken']))
  const get = (path: string) => owner(http.get('/v1/' + path))
  const post = (path: string, body: object) => owner(http.post('/v1/' + path)).send(body)
  const patch = (path: string, body: object) => owner(http.patch('/v1/' + path)).send(body)
  const remove = (path: string) => owner(http.delete('/v1/' + path))
  await check(get('settings/profile'), 200, { username })
  const goals = { water: 89 }
  await check(patch('settings/daily-goals', goals), 200, goals, () => [
    get('settings/daily-goals'),
    goals,
  ])
  const timeZone = 'America/New_York'
  const date = Temporal.Now.plainDateISO(timeZone).toString()
  const goal = { startWeight: 185, goalWeight: 163 }
  const saved = { ...goal, startDate: date }
  await check(
    owner(http.put('/v1/settings/weight-goal')).send({ ...goal, date }),
    200,
    saved,
    () => [get('settings/weight-goal'), saved],
  )
  const entry = { date, weight: 179.4 }
  await check(post('weight-entries', { ...entry, timeZone }), 200, entry, () => [
    get('weight-history'),
    { entries: [entry] },
  ])
  const size = await check(post('serving-sizes', { name: 'cup' }), 201, { name: 'cup' }, (b) => [
    get('serving-sizes'),
    [{ id: b['id'], name: 'cup' }],
  ])
  const food = { name: 'Yogurt', quantity: 1.5, servingSizeId: size['id'], calories: 33.33 }
  const water = { amount: 12 }
  const loggedAt = date + 'T14:00:00Z'
  const daily = () => get('daily-log').query({ date, timeZone })
  for (const [path, input, first, edit, updated] of [
    ['water-entries', water, water, { amount: 7 }, { amount: 7 }],
    ['food-entries', food, { calories: 50 }, { ...food, quantity: 2 }, { calories: 66.66 }],
  ] as const) {
    const created = await check(post(path, { ...input, loggedAt }), 201, first, (b) => [
      get(path + '/' + String(b['id'])),
      input,
    ])
    const item = path + '/' + String(created['id'])
    await check(patch(item, edit), 200, updated, () => [get(item), edit])
    if (path === 'food-entries')
      await check(get('daily-summaries').query({ from: date, to: date, timeZone }), 200, {
        days: [{ date, calories: 66.66 }],
      })
    await check(remove(item), 204, null, () => [daily(), { entries: [] }])
  }
  const external = fakeOpenFoodFacts()
  try {
    await check(get('products/' + NUTELLA_BARCODE), 200, NUTELLA_PRODUCT)
  } finally {
    external.mockRestore()
  }
  const keys = 'settings/api-keys'
  const name = 'Automation'
  const key = await check(
    post(keys, { name, expiresIn: 'never' }),
    201,
    { name, lastUsedAt: null },
    (b) => [get(keys), [{ id: b['id'], name, lastUsedAt: null }]],
  )
  await check(
    http.post('/v1/token').send({ apiKey: key['key'] }),
    200,
    { tokenType: 'Bearer' },
    () => [get(keys), [{ name, lastUsedAt: expect.any(String) as unknown }]],
  )
  await check(
    withBearer(http.post('/v1/mcp'), String(key['key']))
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2025-06-18')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    200,
    {
      id: 1,
      result: {
        tools: expect.arrayContaining([expect.objectContaining({ name: 'log_water' })]) as unknown,
      },
    },
  )
  await check(http.get('/v1/mcp'), 405, { message: 'Method Not Allowed' })
  await check(remove(keys + '/' + String(key['id'])), 204, null, () => [get(keys), []])
  const newPassword = 'changed-password-123'
  await check(
    owner(http.put('/v1/settings/password')).send({
      currentPassword: password,
      newPassword,
      confirmPassword: newPassword,
    }),
    204,
    null,
    () => [http.post('/v1/login').send({ username, password: newPassword }), login],
  )
  await check(owner(http.post('/v1/logout')), 204, null, () => [
    get('session'),
    { state: 'anonymous' },
  ])
  const dir = await mkdtemp(join(tmpdir(), 'oct-contract-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'issuer.db'), 'granular')
  const issuer = await fixture.openHttp()
  onTestFinished(() => issuer.app.close())
  const token = await accessTokenFor(
    issuer.app,
    fixture.credentials.username,
    fixture.credentials.password,
  )
  await issuer.connect(claude, fixture.credentials, ['mcp:get_meals', 'mcp:log_water'])
  const api = request(issuer.app.getHttpServer())
  const url = '/v1/settings/connections'
  const list = () => withBearer(api.get(url + '/tools'), token)
  const settings = httpContract(issuer.app, covered)
  const result = await settings.check(list(), 200, {
    editable: true,
    connections: [{ client: 'Claude', tools: ['get_meals', 'log_water'] }],
  })
  const id = (result['connections'] as [{ grantId: string }])[0].grantId
  const resource = url + '/' + id
  const tools = ['log_water']
  await settings.check(
    withBearer(api.patch(resource), token).send({ changes: { get_meals: false } }),
    200,
    { tools },
    () => [list(), { connections: [{ grantId: id, tools }] }],
  )
  await settings.check(withBearer(api.delete(resource), token), 204, null, () => [
    withBearer(api.get(url), token),
    { enabled: true, connections: [] },
  ])
  complete()
  settings.complete()
}, 30000)

it('rejects missing, unrelated and incorrect HTTP readbacks even with a successful write', async () => {
  const app = await createTestApp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const { check } = httpContract(app)
  const password = 'correct-horse-battery-staple'
  const registration = await http
    .post('/v1/register')
    .send({ username: 'ana', password, confirmPassword: password })
    .expect(201)
  const owner = (test: request.Test) =>
    withBearer(test, (registration.body as { accessToken: string }).accessToken)
  const water = '/v1/water-entries'
  const add = async (amount: number) => {
    const response = await owner(http.post(water)).send({ amount }).expect(201)
    return water + '/' + String((response.body as { id: number }).id)
  }
  const first = await add(7)
  const second = await add(12)
  await expect(
    check(owner(http.patch(second)).send({ amount: 8 }), 200, { amount: 8 }, () => [
      owner(http.get(first)),
      { amount: 7 },
    ]),
  ).rejects.toThrow('read back the written entry')
  const timeZone = 'America/New_York'
  const date = Temporal.Now.plainDateISO(timeZone).toString()
  const created = await check(
    owner(http.post(water)).send({ amount: 11 }),
    201,
    { amount: 11 },
    (b) => [owner(http.get(water + '/' + String(b['id']))), { amount: 11 }],
  )
  await expect(
    check(owner(http.delete(water + '/' + String(created['id']))), 204, null, () => [
      owner(http.get('/v1/daily-log')).query({ date: '2001-01-01', timeZone }),
      { entries: [] },
    ]),
  ).rejects.toThrow('read the affected day')
  await expect(
    check(
      owner(http.post('/v1/weight-entries')).send({ weight: 179.4, date, timeZone }),
      200,
      { date },
      () => [owner(http.get('/v1/weight-history')), { entries: expect.any(Array) as unknown }],
    ),
  ).rejects.toThrow('assert date and weight')
  const path = '/v1/settings/daily-goals'
  const save = (water: number) => owner(http.patch(path)).send({ water })
  await expect(check(save(77), 200, { water: 77 })).rejects.toThrow('Missing HTTP readback')
  await expect(
    check(save(78), 200, { water: 78 }, () => [http.get('/v1/health'), { status: 'ok' }]),
  ).rejects.toThrow('wrong readback')
  await expect(
    check(save(79), 200, { water: 79 }, () => [owner(http.get(path)), { water: 78 }]),
  ).rejects.toThrow('GET /v1/settings/daily-goals')
  await check(save(80), 200, { water: 80 }, () => [owner(http.get(path)), { water: 80 }])
  await expect(
    check(owner(http.post('/v1/logout')), 204, null, () => [
      http.get('/v1/session'),
      { state: 'anonymous' },
    ]),
  ).rejects.toThrow('same session')
})

it('keeps a route missing until an actual HTTP request meets its contract', async () => {
  const app = await createTestApp()
  onTestFinished(() => app.close())
  const audit = httpContract(app)
  const route = 'GET /v1/health'
  expect(audit.missing()).toContain(route)
  expect(await app.get(HealthController).check()).toEqual({ status: 'ok' })
  expect(audit.missing()).toContain(route)
  const health = () => request(app.getHttpServer()).get('/v1/health')
  await expect(audit.check(health(), 200, {})).rejects.toThrow('empty contract')
  expect(audit.missing()).toContain(route)
  await audit.check(health(), 200, { status: 'ok' })
  expect(audit.missing()).not.toContain(route)
})

it('audits successful discovery, approval, token use and revocation through registered OAuth endpoints and delegated MCP', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-http-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'grants.db'))
  const issuer = await fixture.openHttp()
  onTestFinished(() => issuer.app.close())
  const server: Server = issuer.app.getHttpServer()
  const served = new Set<string>()
  server.prependListener('request', (req, res) => {
    const path = req.method + ' ' + req.url?.split('?')[0]
    res.once('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) served.add(path)
    })
  })
  const api = request(server)
  const origin = 'https://oct.invalid'
  const resource = '/.well-known/oauth-protected-resource'
  const metadata = '/.well-known/oauth-authorization-server/api/auth'
  for (const suffix of ['', '/mcp']) {
    const response = await api.get(resource + suffix).expect(200)
    expect(response.body).toMatchObject({
      resource: origin + '/mcp',
      authorization_servers: [origin + '/api/auth'],
    })
  }
  const discovery = await api.get(metadata).expect(200)
  expect(discovery.body).toMatchObject({
    issuer: origin + '/api/auth',
    code_challenge_methods_supported: ['S256'],
    token_endpoint: origin + '/api/auth/oauth2/token',
  })
  const pair = await issuer.connect(claude)
  const tools = () =>
    api
      .post('/mcp')
      .set('Authorization', 'Bearer ' + pair.access_token)
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2025-06-18')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
  expect((await tools().expect(200)).body).toMatchObject({
    result: { tools: [{ name: 'get_meals' }, { name: 'get_food_entry' }] },
  })
  expect((await issuer.revoke(claude, pair.access_token)).status).toBe(200)
  await tools().expect(401)
  expect([...served].sort()).toEqual([...oauthHttpEndpoints(), 'POST /mcp'].sort())
}, 30000)

it('scopes request ids to the actor across sessions and to the entry type', async () => {
  const app = await createTestApp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const { check } = httpContract(app)
  const password = 'correct-horse-battery-staple'
  for (const username of ['ana', 'ben']) await seedUser(app.get(Database), { username, password })
  const requestId = randomUUID()
  const water = (token: string, amount: number, saved: number) =>
    check(
      withBearer(http.post('/v1/water-entries'), token).send({ requestId, amount }),
      201,
      { amount: saved },
      (b) => [
        withBearer(http.get('/v1/water-entries/' + String(b['id'])), token),
        { amount: saved },
      ],
    )
  const ana = await accessTokenFor(app, 'ana', password)
  const first = await water(ana, 16, 16)
  const ben = await water(await accessTokenFor(app, 'ben', password), 12, 12)
  expect(ben['id']).not.toBe(first['id'])
  const cup = await withBearer(http.post('/v1/serving-sizes'), ana)
    .send({ name: 'cup' })
    .expect(201)
  const food = {
    name: 'Yogurt',
    servingSizeId: (cup.body as { id: number }).id,
    quantity: 2,
    calories: 55,
  }
  await check(
    withBearer(http.post('/v1/food-entries'), ana).send({ ...food, requestId }),
    201,
    { calories: 110 },
    (b) => [withBearer(http.get('/v1/food-entries/' + String(b['id'])), ana), food],
  )
  expect(await water(await accessTokenFor(app, 'ana', password), 8, 16)).toEqual(first)
})

it.each(['water', 'food'])('rejects a same-day shift of the requested %s instant', async (kind) => {
  const app = await createTestApp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const { check } = httpContract(app)
  const password = 'correct-horse-battery-staple'
  const registration = await http
    .post('/v1/register')
    .send({ username: 'ana', password, confirmPassword: password })
    .expect(201)
  const owner = (test: request.Test) =>
    withBearer(test, (registration.body as { accessToken: string }).accessToken)
  const path = '/v1/' + kind + '-entries'
  const loggedAt = '2026-02-12T09:00:00-05:00'
  const shifted = '2026-02-12T15:00:00.000Z'
  const input =
    kind === 'food'
      ? {
          name: 'Yogurt',
          quantity: 1,
          calories: 55,
          servingSizeId: (
            (await owner(http.post('/v1/serving-sizes')).send({ name: 'cup' }).expect(201))
              .body as { id: number }
          ).id,
        }
      : { amount: 16 }
  const requestId = randomUUID()
  const post = (id: string, data: object, time: string, saved: object) =>
    check(
      owner(http.post(path)).send({ ...data, requestId: id, loggedAt: time }),
      201,
      { type: kind },
      (b) => [owner(http.get(path + '/' + String(b['id']))), saved],
    )
  const correction = kind === 'food' ? { ...input, calories: 66, quantity: 2 } : { amount: 12 }
  const first = await post(requestId, input, loggedAt, input)
  expect(await post(requestId, correction, shifted, input)).toEqual(first)
  const fresh = await post(randomUUID(), correction, shifted, correction)
  expect(fresh['id']).not.toBe(first['id'])
  expect(fresh['loggedAt']).toBe(shifted)
  const service = kind === 'food' ? app.get(FoodEntriesService) : app.get(WaterEntriesService)
  const wrong = kind === 'food' ? { ...first, calories: 66 } : { ...first, amount: 12 }
  const fault = vi
    .spyOn(service, 'create')
    .mockResolvedValueOnce(wrong as Awaited<ReturnType<typeof service.create>>)
  await expect(post(requestId, correction, shifted, input)).rejects.toThrow('saved response')
  fault.mockRestore()
  const create = () =>
    check(owner(http.post(path)).send({ ...input, loggedAt }), 201, { type: kind }, (b) => [
      owner(http.get(path + '/' + String(b['id']))),
      input,
    ])
  const created = await create()
  const item = path + '/' + String(created['id'])
  const edit = kind === 'food' ? { ...input, quantity: 2 } : { amount: 8 }
  await check(
    owner(http.patch(item)).send({ ...edit, loggedAt: shifted }),
    200,
    { loggedAt: '2026-02-12T14:00:00.000Z' },
    () => [owner(http.get(item)), edit],
  )
  if (kind === 'food') {
    const service = app.get(FoodEntriesService)
    const write = service.create.bind(service)
    vi.spyOn(service, 'create').mockImplementationOnce(async (user, data) => ({
      ...(await write(user, { ...data, loggedAt: shifted })),
      loggedAt,
    }))
  } else {
    const service = app.get(WaterEntriesService)
    const write = service.create.bind(service)
    vi.spyOn(service, 'create').mockImplementationOnce((actor, data) =>
      write(actor, { ...data, loggedAt: shifted }),
    )
  }
  await expect(create()).rejects.toThrow(
    kind === 'food' ? 'persisted loggedAt' : 'response loggedAt',
  )
})
