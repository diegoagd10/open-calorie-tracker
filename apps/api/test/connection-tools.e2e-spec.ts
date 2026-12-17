import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { McpOperation } from '@open-calorie-tracker/shared'
import { sql } from 'drizzle-orm'
import request from 'supertest'
import { expect, it, onTestFinished, vi } from 'vite-plus/test'
import type { IssuerConfig } from '../src/config/oauth.js'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { accessTokenFor, signAccessToken, withBearer } from './app.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude } from './oauth-clients.js'
import { grantFixture, issued } from './oauth-grant.js'

const url = '/v1/settings/connections'
type Changes = Partial<Record<McpOperation, boolean>>
const approved = ['mcp:get_meals', 'mcp:log_water', 'mcp:delete_water_entry', 'offline_access']

const temporary = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-tools-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  return 'file:' + join(dir, 'tools.db')
}

const start = async (mode: IssuerConfig['mode'] = 'granular', scopes = approved) => {
  const fixture = await oauthHttpFixture(await temporary(), mode)
  const { app, connect, renew } = await fixture.openHttp()
  onTestFinished(() => app.close())
  const http = request(app.getHttpServer())
  const { username, password } = fixture.credentials
  const owner = await accessTokenFor(app, username, password)
  const pair = await connect(claude, fixture.credentials, scopes)
  const settings = async () =>
    (await withBearer(http.get(url + '/tools'), owner).expect(200)).body as {
      enabled: boolean
      editable: boolean
      connections: { grantId: string; tools: string[]; offline: boolean }[]
    }
  const [connection] = (await settings()).connections
  if (!connection) throw new Error('Expected a connection')
  const send = (body: unknown, id = connection.grantId, session: string | null = owner) =>
    withBearer(http.patch(url + '/' + id), session).send(body as object)
  const change = (changes: Changes, id?: string, session?: string | null) =>
    send({ changes }, id, session)
  const tools = async (token: string) => {
    const response = await http
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2025-06-18')
      .set('Authorization', 'Bearer ' + token)
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    if (response.status !== 200) return response.status
    return (response.body as { result: { tools: { name: string }[] } }).result.tools
      .map(({ name }) => name)
      .sort()
  }
  return { app, http, owner, pair, renew, settings, send, change, tools, connection }
}

it('narrows and widens the same bearer token, keeps offline access and survives refresh', async () => {
  const { pair, renew, settings, change, tools } = await start()
  expect(await tools(pair.access_token)).toEqual(['delete_water_entry', 'get_meals', 'log_water'])

  await change({ get_meals: false, delete_water_entry: false }).expect(200, {
    tools: ['log_water'],
  })
  expect(await tools(pair.access_token)).toEqual(['log_water'])
  expect((await settings()).connections).toMatchObject([{ tools: ['log_water'], offline: true }])

  await change({ log_weight: true, get_meals: true }).expect(200, {
    tools: ['get_meals', 'log_water', 'log_weight'],
  })
  expect(await tools(pair.access_token)).toEqual(['get_meals', 'log_water', 'log_weight'])
  expect((await settings()).connections).toMatchObject([
    { tools: ['get_meals', 'log_water', 'log_weight'], offline: true },
  ])

  if (!pair.refresh_token) throw new Error('Expected offline access')
  const renewed = await renew(claude, pair.refresh_token)
  expect(renewed.scope).toBe('mcp:get_meals mcp:log_water mcp:log_weight offline_access')
  expect(await tools(renewed.access_token)).toEqual(['get_meals', 'log_water', 'log_weight'])
  await change({ log_water: false, log_weight: false }).expect(200, { tools: ['get_meals'] })
  if (!renewed.refresh_token) throw new Error('Expected rotation')
  const next = await renew(claude, renewed.refresh_token)
  expect(next.scope).toBe('mcp:get_meals offline_access')
  expect(await tools(next.access_token)).toEqual(['get_meals'])
  expect((await settings()).connections).toHaveLength(1)
})

it('shows a legacy grant as tools and replaces it with the chosen tools', async () => {
  const { app, pair, settings, change, tools } = await start('granular', [
    'mcp:get_meals',
    'offline_access',
  ])
  const { db } = app.get(Database)
  await db.run(sql`UPDATE oauth_connections SET scopes='meals:read meals:append offline_access'`)
  expect((await settings()).connections).toMatchObject([
    { tools: ['get_meals', 'get_food_entry', 'log_food'], offline: true },
  ])
  expect(await tools(pair.access_token)).toEqual(['get_food_entry', 'get_meals', 'log_food'])
  await change({
    get_daily_log: true,
    get_meals: false,
    get_food_entry: false,
    log_food: false,
  }).expect(200, { tools: ['get_daily_log'] })
  expect((await settings()).connections).toMatchObject([
    { tools: ['get_daily_log'], offline: true },
  ])
  expect(await tools(pair.access_token)).toEqual(['get_daily_log'])
})

it('keeps a grant without offline access offline-free', async () => {
  const { settings, change } = await start('granular', ['mcp:get_meals', 'mcp:log_water'])
  await change({ get_meals: false, get_product: true }).expect(200, {
    tools: ['log_water', 'get_product'],
  })
  expect((await settings()).connections).toMatchObject([
    { tools: ['log_water', 'get_product'], offline: false },
  ])
})

it('refuses to turn off the last tool and leaves the grant as it was', async () => {
  const { pair, settings, change, tools, connection } = await start('granular', [
    'mcp:get_meals',
    'offline_access',
  ])
  await change({ get_meals: false }).expect(409)
  await change({ get_meals: false, log_water: false }).expect(409)
  expect((await settings()).connections).toMatchObject([{ tools: connection.tools }])
  expect(await tools(pair.access_token)).toEqual(['get_meals'])
})

it('rejects invalid changes, foreign or retired grants and other credentials', async () => {
  const { app, http, owner, pair, settings, send, change, tools, connection } = await start()
  for (const body of [
    {},
    { changes: {} },
    { changes: { meals_read: true } },
    { changes: { get_meals: 'on' } },
    { tools: ['get_meals'] },
    { changes: { get_meals: true }, scopes: ['offline_access'] },
  ])
    await send(body).expect(400)
  await change({ get_product: true }, 'not-a-grant').expect(400)
  await change({ get_product: true }, randomUUID()).expect(404)
  await change({ get_product: true }, connection.grantId, null).expect(401)
  const key = await signAccessToken({ scope: 'water-entries:read' })
  await change({ get_product: true }, connection.grantId, key).expect(403)
  await change({ get_product: true }, connection.grantId, pair.access_token).expect(401)
  await withBearer(http.get(url + '/tools'), key).expect(403)

  const password = randomUUID()
  await seedUser(app.get(Database), { username: 'bob', password })
  const other = await accessTokenFor(app, 'bob', password)
  await change({ get_product: true }, connection.grantId, other).expect(404)
  expect((await settings()).connections).toMatchObject([{ tools: connection.tools }])

  await withBearer(http.delete(url + '/' + connection.grantId), owner).expect(204)
  await change({ get_product: true }).expect(404)
  expect(await tools(pair.access_token)).toBe(401)
})

it('refuses changes when the server does not issue granular tools', async () => {
  const { settings, change, connection } = await start('append', [
    'meals:read',
    'meals:append',
    'offline_access',
  ])
  expect(await settings()).toMatchObject({ enabled: true, editable: false })
  await change({ get_meals: false }).expect(409)
  expect((await settings()).connections).toMatchObject([{ tools: connection.tools }])
})

const latch = () => {
  let open = () => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

type Pause = 'issuance' | 'delivery'
type Service = Awaited<ReturnType<Awaited<ReturnType<typeof grantFixture>>['open']>>

const paused = async (service: Service, at: Pause, start: () => Promise<Response>) => {
  const reached = latch()
  const gate = latch()
  const hold = async <T>(result: T) => {
    reached.open()
    await gate.opened
    return result
  }
  if (at === 'issuance') {
    const handle = service.issuer.handler.bind(service.issuer)
    vi.spyOn(service.issuer, 'handler').mockImplementationOnce(async (request) =>
      hold(await handle(request)),
    )
  } else {
    const read = service.reader.introspect.bind(service.reader)
    vi.spyOn(service.reader, 'introspect').mockImplementationOnce(async (token) =>
      hold(await read(token)),
    )
  }
  const response = start()
  await reached.opened
  return () => {
    gate.open()
    return response
  }
}

it.each<[Pause, string, Changes, McpOperation[]]>([
  ['issuance', 'narrows', { log_water: false }, ['get_meals']],
  ['issuance', 'widens', { log_weight: true }, ['get_meals', 'log_water', 'log_weight']],
  ['delivery', 'narrows', { log_water: false }, ['get_meals']],
  ['delivery', 'widens', { log_weight: true }, ['get_meals', 'log_water', 'log_weight']],
])(
  'delivers a refresh paused at %s that %s with the current tools and keeps the grant',
  async (at, _, changes, chosen) => {
    const fixture = await grantFixture(await temporary(), 'granular')
    const service = await fixture.open()
    onTestFinished(() => service.app.close())
    const first = await issued(
      await service.exchange(
        await service.approve(claude, ['mcp:get_meals', 'mcp:log_water', 'offline_access']),
      ),
    )
    if (!first.refresh_token) throw new Error('Expected offline access')
    const refresh = first.refresh_token
    const [connection] = (await service.access.list(service.owner)).connections
    if (!connection) throw new Error('Expected a connection')

    const release = await paused(service, at, () => service.renew(claude, refresh))
    await service.access.change(service.owner, connection.grantId, changes)
    const pair = await issued(await release())
    vi.restoreAllMocks()

    const expected = chosen.map((tool) => 'mcp:' + tool)
    expect((await service.access.resolve(pair.access_token))?.permissions).toEqual(expected)
    expect((await service.access.resolve(first.access_token))?.permissions).toEqual(expected)
    expect((await service.access.access(service.owner)).connections).toMatchObject([
      { grantId: connection.grantId, tools: chosen, offline: true },
    ])
    if (!pair.refresh_token) throw new Error('Expected rotation')
    const next = await issued(await service.renew(claude, pair.refresh_token))
    expect(next.scope.split(' ').sort()).toEqual([...expected, 'offline_access'].sort())
  },
)

it('replays a retried refresh inside the grace window after a tool change', async () => {
  const fixture = await grantFixture(await temporary(), 'granular')
  const service = await fixture.open()
  onTestFinished(() => service.app.close())
  const first = await issued(
    await service.exchange(
      await service.approve(claude, ['mcp:get_meals', 'mcp:log_water', 'offline_access']),
    ),
  )
  if (!first.refresh_token) throw new Error('Expected offline access')
  const [connection] = (await service.access.list(service.owner)).connections
  if (!connection) throw new Error('Expected a connection')
  const rotated = await issued(await service.renew(claude, first.refresh_token))
  await service.access.change(service.owner, connection.grantId, { log_water: false })
  const retried = await issued(await service.renew(claude, first.refresh_token))
  expect(retried.access_token).toBe(rotated.access_token)
  expect(retried.scope).toBe('mcp:get_meals offline_access')
  expect((await service.access.resolve(retried.access_token))?.permissions).toEqual([
    'mcp:get_meals',
  ])
  expect((await service.access.list(service.owner)).connections).toHaveLength(1)
})
