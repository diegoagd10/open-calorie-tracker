import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { expect, it, onTestFinished, vi } from 'vite-plus/test'
import { z } from 'zod'
import { OAuthAccess } from '../src/auth/oauth/access.js'
import { Database } from '../src/db/database.js'
import { seedUser, seedApiKey } from '../src/db/seed.js'
import request from 'supertest'
import { seedEntries, TEST_ENV } from './app.js'
import { oauthHttpFixture } from './oauth-client-flow.js'
import { claude, chatgpt } from './oauth-clients.js'

const origin = 'https://oct.invalid'
const protocol = '2025-06-18'
const rpc = (method: string, params: object = {}) => ({ jsonrpc: '2.0', id: 1, method, params })
const initialize = rpc('initialize', {
  clientInfo: { name: 'trial', version: '1' },
  capabilities: {},
  protocolVersion: protocol,
})
const day = { date: '2026-10-26', timeZone: 'America/New_York' }
const start = async (mode: 'read' | 'append' | 'granular' = 'append') => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-meals-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const fixture = await oauthHttpFixture('file:' + join(dir, 'private.db'), mode)
  const { app, connect, revoke } = await fixture.openHttp()
  const http = request(app.getHttpServer())
  onTestFinished(() => app.close())
  const database = app.get(Database)
  const post = (body: object = rpc('tools/list'), token?: string, path = '/mcp') => {
    const request = http
      .post(path)
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', protocol)
    if (token) request.set('Authorization', 'Bearer ' + token)
    return request.send(body)
  }
  const call = async (token: string, name: string, args: object) => {
    const response = await post(rpc('tools/call', { name, arguments: args }), token)
    expect(response.status).toBe(200)
    return z
      .object({
        result: z.object({
          isError: z.boolean().optional(),
          structuredContent: z.record(z.string(), z.unknown()).optional(),
          content: z.array(z.object({ text: z.string() })),
          _meta: z.record(z.string(), z.unknown()).optional(),
        }),
      })
      .parse(response.body).result
  }
  return { app, database, fixture, http, connect, revoke, post, call }
}

it('challenges on the canonical resource before reading a request, and rejects other methods and origins', async () => {
  const { post, http } = await start()
  const anonymous = await post()
  expect(anonymous.status).toBe(401)
  expect(anonymous.headers['www-authenticate']).toBe(
    'Bearer resource_metadata="' +
      origin +
      '/.well-known/oauth-protected-resource/mcp", scope="meals:read meals:append"',
  )
  expect(anonymous.headers['cache-control']).toBe('no-store')
  for (const query of [http.get('/mcp'), http.delete('/mcp'), http.put('/mcp')]) {
    const result = await query
    expect(result.status).toBe(405)
    expect(result.headers['allow']).toBe('POST')
  }
  expect((await post().set('Origin', 'https://wrong.invalid')).status).toBe(403)
  expect((await post().set('Origin', origin)).status).toBe(401)
  expect((await post().set('Authorization', 'Basic invalid')).status).toBe(401)
  expect((await post({}, undefined, '/mcp/')).status).toBe(404)
  expect((await post({}, undefined, '/MCP')).status).toBe(404)
})

it.each([claude, chatgpt])(
  'lists and invokes only permitted food reads for $client_name',
  async (client) => {
    const { database, fixture, connect, revoke, post, call } = await start()
    const first = await seedEntries(database, fixture.credentials.username.toLowerCase())
    await seedUser(database, { username: 'second', password: randomUUID() })
    const other = await seedEntries(database, 'second')
    const token = (await connect(client)).access_token
    const init = await post(initialize, token)
    expect(init.status).toBe(200)
    expect(init.body).toMatchObject({ result: { protocolVersion: protocol } })
    expect(init.headers['mcp-session-id']).toBeUndefined()
    const list = await post(rpc('tools/list'), token)
    const {
      result: { tools },
    } = z
      .object({ result: z.object({ tools: z.array(z.looseObject({ name: z.string() })) }) })
      .parse(list.body)
    expect(tools.map((tool) => tool.name)).toEqual(['get_meals', 'get_food_entry'])
    const schemes = [{ type: 'oauth2', scopes: ['meals:read'] }]
    for (const tool of tools)
      expect(tool).toMatchObject({
        securitySchemes: schemes,
        _meta: { securitySchemes: schemes },
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      })
    const meals = await call(token, 'get_meals', day)
    expect(meals.structuredContent).toEqual({
      ...day,
      entries: [expect.objectContaining({ name: 'Oatmeal', id: first.foodId, type: 'food' })],
    })
    expect(JSON.parse(meals.content[0]?.text ?? '')).toEqual(meals.structuredContent)

    const different = { ...day, timeZone: 'Pacific/Kiritimati' }
    expect((await call(token, 'get_meals', different)).structuredContent).toEqual({
      ...different,
      entries: [],
    })
    const found = await call(token, 'get_food_entry', { id: first.foodId })
    expect(found.structuredContent).toMatchObject({
      name: 'Oatmeal',
      calories: 150,
      id: first.foodId,
    })
    expect(found.structuredContent).not.toHaveProperty('userId')
    expect(found.structuredContent).not.toHaveProperty('requestId')
    expect((await call(token, 'get_food_entry', { id: other.foodId })).isError).toBe(true)
    expect((await call(token, 'get_meals', { ...day, timeZone: 'bad' })).isError).toBe(true)
    expect((await call(token, 'get_food_entry', { id: first.foodId, userId: 2 })).isError).toBe(
      true,
    )
    const counts = () =>
      database.db.get(
        sql`SELECT (SELECT count(*) FROM food_entries) AS foods, (SELECT count(*) FROM serving_sizes) AS sizes`,
      )
    const before = await counts()
    const refused = await call(token, 'log_food', {
      name: 'Snack',
      servingSize: 'bar',
      quantity: 1,
      calories: 80,
      requestId: randomUUID(),
    })
    expect(refused.isError).toBe(true)
    expect(refused._meta?.['mcp/www_authenticate']).toEqual([
      expect.stringContaining('meals:read meals:append'),
    ])
    expect((await call(token, 'delete_food_entry', { id: first.foodId })).isError).toBe(true)
    expect(await counts()).toEqual(before)
    expect((await post(initialize, token, '/v1/mcp')).status).toBe(401)
    expect((await revoke(client, token)).status).toBe(200)
    expect((await post(initialize, token)).status).toBe(401)
  },
)

it('does not accept web or API credentials as delegated tokens', async () => {
  const { database, http, fixture, post } = await start()
  const username = fixture.credentials.username
  const key = await seedApiKey(
    database,
    { username, name: 'Integration', expiresIn: '30d' },
    TEST_ENV.API_KEY_SECRET,
  )
  const bearer = z.object({ accessToken: z.string() })
  const api = bearer.parse((await http.post('/v1/token').send({ apiKey: key.key })).body)
  const web = bearer.parse((await http.post('/v1/login').send(fixture.credentials)).body)
  for (const token of [key.key, api.accessToken, web.accessToken, randomUUID()]) {
    expect((await post(initialize, token)).status).toBe(401)
  }
  expect((await post(initialize, api.accessToken, '/v1/mcp')).status).toBe(200)
})

it('bounds JSON input, fails closed on a reader outage, and throttles one IP', async () => {
  const { app, post, http, connect } = await start()
  const token = (await connect()).access_token
  const raw = (body: string, type: string) =>
    http
      .post('/mcp')
      .set('Authorization', 'Bearer ' + token)
      .set('Content-Type', type)
      .send(body)
  expect((await raw('{', 'application/json')).status).toBe(400)
  expect((await raw('{}', 'text/plain')).status).toBe(415)
  expect(
    (await raw(JSON.stringify({ data: 'x'.repeat(100_000) }), 'application/json')).status,
  ).toBe(413)
  const error = randomUUID()
  vi.spyOn(app.get(OAuthAccess), 'resolve').mockRejectedValueOnce(new Error(error))
  const unavailable = await post(initialize, token)
  expect(unavailable.status).toBe(503)
  expect(unavailable.text).not.toContain(error)
  for (let i = 0; i < 120; i++) await post().set('X-Forwarded-For', '192.0.2.15')
  expect((await post().set('X-Forwarded-For', '192.0.2.15')).status).toBe(429)
  expect((await post().set('X-Forwarded-For', '192.0.2.16')).status).toBe(401)
})

it('requests only read access in read mode and withholds unavailable writes', async () => {
  const { app, post, call, connect } = await start('read')
  expect((await post()).headers['www-authenticate']).toBe(
    'Bearer resource_metadata="' +
      origin +
      '/.well-known/oauth-protected-resource/mcp", scope="meals:read"',
  )
  const token = (await connect()).access_token
  const hidden = await call(token, 'log_food', {})
  expect(hidden.isError).toBe(true)
  expect(JSON.stringify(hidden)).not.toContain('meals:append')
  const access = app.get(OAuthAccess)
  const actor = await access.resolve(token)
  if (!actor) throw new Error('Expected active grant')
  vi.spyOn(access, 'resolve').mockResolvedValueOnce({ ...actor, permissions: [] })
  const denied = await post(initialize, token)
  expect(denied.status).toBe(403)
  expect(denied.headers['www-authenticate']).toContain('insufficient_scope')
})

it.each([
  {
    mode: 'append',
    scopes: ['meals:read', 'meals:append'],
    tools: ['get_meals', 'get_food_entry', 'log_food'],
    tool: 'log_food',
    input: { name: 'Toast', quantity: 1, servingSize: 'slice', calories: 70 },
    type: 'food',
  },
  {
    mode: 'granular',
    scopes: ['mcp:log_water'],
    tools: ['log_water'],
    tool: 'log_water',
    input: { amount: 8 },
    type: 'water',
  },
] as const)(
  'allows $tool with a Never grant until Grok Bot disconnects',
  async ({ mode, scopes, tools, tool, input, type }) => {
    const { fixture, connect, http, call, revoke, post, app } = await start(mode)
    const client = {
      client_id: 'grok-bot',
      redirect_uris: ['https://www.cursor.com/agents/mcp/oauth/callback'],
    } as const
    const { access_token: token } = await connect(
      client,
      fixture.credentials,
      scopes,
      scopes,
      'never',
    )
    expect(await app.get(OAuthAccess).list(fixture.owner)).toMatchObject({
      connections: [{ client: 'Grok Bot', expiresAt: null, tools, offline: false }],
    })
    const result = await call(token, tool, {
      ...input,
      loggedAt: '2026-10-26T13:00:00Z',
      requestId: randomUUID(),
    })
    expect(result.structuredContent).toMatchObject({ type, ...input })
    const login = await http.post('/v1/login').send(fixture.credentials).expect(200)
    const owner = 'Bearer ' + z.object({ accessToken: z.string() }).parse(login.body).accessToken
    const diary = await http.get('/v1/daily-log').query(day).set('Authorization', owner).expect(200)
    expect(diary.body).toMatchObject({ entries: [{ type, ...input }] })
    expect((await revoke(client, token)).status).toBe(200)
    expect((await post(rpc('tools/list'), token)).status).toBe(401)
  },
)

it.each([claude, chatgpt])(
  'logs one food entry per intent with explicit append approval for $client_name',
  async (client) => {
    const { app, fixture, http, connect, post, call, revoke } = await start()
    const token = (
      await connect(client, fixture.credentials, ['meals:read', 'meals:append', 'offline_access'])
    ).access_token
    const list = await post(rpc('tools/list'), token)
    const schemes = [{ type: 'oauth2', scopes: ['meals:read', 'meals:append'] }]
    expect(list.body).toMatchObject({
      result: {
        tools: [
          { name: 'get_meals' },
          { name: 'get_food_entry' },
          {
            name: 'log_food',
            securitySchemes: schemes,
            _meta: { securitySchemes: schemes },
            annotations: {
              readOnlyHint: false,
              destructiveHint: false,
              idempotentHint: true,
              openWorldHint: false,
            },
            inputSchema: { required: expect.arrayContaining(['requestId']) as unknown },
          },
        ],
      },
    })
    const food = {
      name: 'Snack',
      quantity: 2,
      servingSize: '  1  bar ',
      calories: 80,
      protein: 1,
      loggedAt: '2026-10-26T13:00:00Z',
    }
    const args = { ...food, requestId: randomUUID() }
    for (const invalid of [
      food,
      { ...food, requestId: 'bad' },
      { ...args, userId: 2 },
      { ...args, servingSizeId: 1 },
      { ...args, servingSize: ' ' },
      { ...args, quantity: 0 },
    ])
      expect((await call(token, 'log_food', invalid)).isError).toBe(true)
    for (const tool of [
      'update_food_entry',
      'delete_food_entry',
      'create_serving_size',
      'log_water',
    ])
      expect((await call(token, tool, args)).isError).toBe(true)
    const [one, two] = await Promise.all([
      call(token, 'log_food', args),
      call(token, 'log_food', { ...args, servingSize: 'bag' }),
    ])
    expect(one.structuredContent).toMatchObject({
      type: 'food',
      name: 'Snack',
      calories: 160,
      protein: 2,
      quantity: 2,
    })
    expect(two).toEqual(one)
    expect(one.structuredContent).not.toHaveProperty('userId')
    expect(one.structuredContent).not.toHaveProperty('requestId')
    expect(JSON.parse(one.content[0]?.text ?? '')).toEqual(one.structuredContent)
    const { id, servingSize } = z
      .object({ id: z.int(), servingSize: z.enum(['1 bar', 'bag']) })
      .parse(one.structuredContent)
    const login = await http.post('/v1/login').send(fixture.credentials)
    const bearer = 'Bearer ' + z.object({ accessToken: z.string() }).parse(login.body).accessToken
    const diary = async () =>
      (await http.get('/v1/daily-log').query(day).set('Authorization', bearer)).body as unknown
    const sizes = async () =>
      (await http.get('/v1/serving-sizes').set('Authorization', bearer)).body as unknown
    expect(await diary()).toMatchObject({ entries: [{ id, name: 'Snack', servingSize }] })
    expect(await sizes()).toMatchObject([{ name: servingSize }])
    await http
      .delete('/v1/food-entries/' + id)
      .set('Authorization', bearer)
      .expect(204)
    expect((await call(token, 'log_food', { ...args, servingSize: 'different' })).isError).toBe(
      true,
    )
    const access = app.get(OAuthAccess)
    const actor = await access.resolve(token)
    expect((await revoke(client, token)).status).toBe(200)
    vi.spyOn(access, 'resolve').mockResolvedValueOnce(actor)
    expect(
      (await call(token, 'log_food', { ...args, requestId: randomUUID(), servingSize: 'new' }))
        .isError,
    ).toBe(true)
    expect((await post(rpc('tools/list'), token)).status).toBe(401)
    expect(await diary()).toMatchObject({ entries: [] })
    expect(await sizes()).toMatchObject([{ name: servingSize }])
  },
)
