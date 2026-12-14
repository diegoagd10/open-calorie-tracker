import {
  API_SCOPES,
  type ApiKey,
  type ApiKeyExpiresIn,
  type DailyLog,
  DEFAULT_DAILY_GOALS,
  ENTRY_DELETED_MESSAGE,
  ENTRY_NOT_FOUND_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  INSUFFICIENT_SCOPE_MESSAGE,
  INVALID_API_KEY_MESSAGE,
  INVALID_BARCODE_MESSAGE,
  MAX_FOOD_NAME_LENGTH,
  MAX_PER_SERVING,
  MAX_WATER_AMOUNT,
  PRODUCT_NOT_FOUND_MESSAGE,
  type ServingSize,
  foodEntrySchema,
  servingSizeSchema,
  waterEntrySchema,
} from '@open-calorie-tracker/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type { ZodType } from 'zod'
import { dayQuerySchema } from '../src/daily-log/day.js'
import { Database } from '../src/db/database.js'
import { seedApiKey, seedUser, seedWaterEntry } from '../src/db/seed.js'
import {
  INVALID_TOKENS,
  TEST_ENV,
  type TestApp,
  accessTokenFor,
  createTestApp,
  seedEntries,
  signAccessToken,
  userIdOf,
  withBearer,
} from './app.js'
import {
  type FakeFetch,
  NUTELLA_BARCODE,
  NUTELLA_PRODUCT,
  fakeOpenFoodFacts,
} from './open-food-facts.js'

const USERNAME = 'diego'
const OTHER_USERNAME = 'ana'
const PASSWORD = 'correct-horse-battery-staple'

const NOW = new Date('2026-10-26T14:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000
const at = (msFromNow: number) => new Date(NOW.getTime() + msFromNow)

const DATE = '2026-10-26'
const TIME_ZONE = 'America/New_York'

const PROTOCOL_VERSION = '2025-06-18'

const TOOLS = [
  'get_daily_log',
  'log_food',
  'get_food_entry',
  'update_food_entry',
  'delete_food_entry',
  'log_water',
  'get_water_entry',
  'update_water_entry',
  'delete_water_entry',
  'log_weight',
  'get_weight_history',
  'list_serving_sizes',
  'create_serving_size',
  'get_product',
]

type Tool = { name: string; description?: string; inputSchema: { type: string } }
type ToolResult = {
  content: { type: string; text: string }[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
}
type RpcResponse<T> = { jsonrpc: '2.0'; id: number; result?: T; error?: unknown }

const messagesOf = (schema: ZodType, value: unknown) => {
  const parsed = schema.safeParse(value)
  if (parsed.success) throw new Error(`${JSON.stringify(value)} is valid`)
  return parsed.error.issues.map((issue) => issue.message)
}

describe('MCP (e2e)', () => {
  let app: TestApp
  let database: Database
  let loginToken: string
  let zapier: ApiKey

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    app = await createTestApp()
    database = app.get(Database)
    await seedUser(database, { username: USERNAME, password: PASSWORD })
    await seedUser(database, { username: OTHER_USERNAME, password: PASSWORD })
    loginToken = await accessTokenFor(app, USERNAME, PASSWORD)
    zapier = await seedKey({ name: 'Zapier', expiresIn: 'never' })
  })

  afterEach(async () => {
    vi.useRealTimers()
    await app.close()
  })

  const http = () => request(app.getHttpServer())

  const seedKey = (key: { name: string; expiresIn: ApiKeyExpiresIn; createdAt?: Date }) =>
    seedApiKey(database, { username: USERNAME, ...key }, TEST_ENV.API_KEY_SECRET)

  const rpc = (method: string, params: object = {}, bearer: string | null = zapier.key) =>
    withBearer(
      http()
        .post('/v1/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('MCP-Protocol-Version', PROTOCOL_VERSION)
        .send({ jsonrpc: '2.0', id: 1, method, params }),
      bearer,
    )

  const initialize = (bearer: string | null = zapier.key) =>
    rpc(
      'initialize',
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'e2e', version: '1.0.0' },
      },
      bearer,
    )

  const resultOf = <T>(response: request.Response) => {
    expect(response.status).toBe(200)
    const body = response.body as RpcResponse<T>
    expect(body.error).toBeUndefined()
    if (body.result === undefined) throw new Error(`No result in ${JSON.stringify(body)}`)
    return body.result
  }

  const toolNames = async (bearer: string = zapier.key) =>
    resultOf<{ tools: Tool[] }>(await rpc('tools/list', {}, bearer)).tools.map((tool) => tool.name)

  const call = async (name: string, args: object, bearer: string = zapier.key) =>
    resultOf<ToolResult>(await rpc('tools/call', { name, arguments: args }, bearer))

  const succeeded = async (name: string, args: object, bearer?: string) => {
    const result = await call(name, args, bearer)
    expect(result.isError ?? false).toBe(false)
    expect(result.content).toEqual([
      { type: 'text', text: JSON.stringify(result.structuredContent) },
    ])
    return result.structuredContent as Record<string, unknown>
  }

  const failed = async (name: string, args: object, bearer?: string) => {
    const result = await call(name, args, bearer)
    expect(result.isError).toBe(true)
    const [content] = result.content
    if (content === undefined) throw new Error('The error has no content')
    return content.text
  }

  const restBody = async (pending: request.Test, bearer = loginToken) => {
    const response = await withBearer(pending, bearer)
    expect(response.status).toBe(200)
    return response.body as unknown
  }

  const dailyLog = async (date = DATE, bearer = loginToken) =>
    (await restBody(
      http().get('/v1/daily-log').query({ date, timeZone: TIME_ZONE }),
      bearer,
    )) as DailyLog

  const servingSizes = async (bearer = loginToken) =>
    (await restBody(http().get('/v1/serving-sizes'), bearer)) as ServingSize[]

  const keys = async () => (await restBody(http().get('/v1/settings/api-keys'))) as ApiKey[]

  const exchange = async () => {
    const response = await http().post('/v1/token').send({ apiKey: zapier.key })
    expect(response.status).toBe(200)
    return (response.body as { accessToken: string }).accessToken
  }

  const scopedToken = async (scope: string) =>
    signAccessToken({ subject: String(await userIdOf(database, USERNAME)), scope })

  const OATMEAL = { name: 'Oatmeal', servingSize: '1 cup', quantity: 2, calories: 150, protein: 5 }

  describe('A — connecting', () => {
    it("A1 — diego's API key opens an MCP session", async () => {
      const response = await initialize()

      expect(response.headers['content-type']).toMatch(/^application\/json/)
      const result = resultOf<{
        serverInfo: { name: string }
        capabilities: Record<string, unknown>
      }>(response)
      expect(result.serverInfo.name).toBe('open-calorie-tracker')
      expect(result.capabilities).toHaveProperty('tools')
      expect(result.capabilities).not.toHaveProperty('resources')
      expect(result.capabilities).not.toHaveProperty('prompts')
    })

    it('A2 — a token exchanged from the key works too', async () => {
      const token = await exchange()

      expect((await rpc('tools/list', {}, token)).status).toBe(200)
    })

    it('keeps the token scoped after revocation until second 600 after issuance', async () => {
      const { waterId } = await seedEntries(database, USERNAME)
      const other = await seedEntries(database, OTHER_USERNAME)
      const token = await exchange()
      vi.setSystemTime(at(60_000))
      const revoked = await withBearer(
        http().delete(`/v1/settings/api-keys/${zapier.id}`),
        loginToken,
      )
      expect(revoked.status).toBe(204)
      expect((await rpc('tools/list')).status).toBe(401)
      expect((await http().post('/v1/token').send({ apiKey: zapier.key })).status).toBe(401)

      vi.setSystemTime(at(599_000))
      expect(await toolNames(token)).toEqual(TOOLS)
      const water = () => withBearer(http().get(`/v1/water-entries/${waterId}`), token)
      const owned = await water()
      expect(owned.status).toBe(200)
      expect(await succeeded('get_water_entry', { id: waterId }, token)).toEqual(owned.body)
      expect(await failed('get_water_entry', { id: other.waterId }, token)).toBe(
        ENTRY_NOT_FOUND_MESSAGE,
      )
      const profile = await withBearer(http().get('/v1/settings/profile'), token)
      expect(profile.status).toBe(403)
      expect(profile.body).toEqual({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Insufficient scope',
      })

      vi.setSystemTime(at(600_000))
      expect((await water()).status).toBe(401)
      expect((await rpc('tools/list', {}, token)).status).toBe(401)
    })

    it('A3 — every request made with a key records its use', async () => {
      vi.setSystemTime(at(5 * 60_000))

      expect((await rpc('tools/list')).status).toBe(200)

      const [key] = await keys()
      expect(key?.lastUsedAt).toBe('2026-10-26T14:05:00.000Z')
    })

    it('A4 — a request with an exchanged token does not touch the key', async () => {
      const token = await exchange()
      vi.setSystemTime(at(5 * 60_000))

      expect((await rpc('tools/list', {}, token)).status).toBe(200)

      const [key] = await keys()
      expect(key?.lastUsedAt).toBe('2026-10-26T14:00:00.000Z')
    })

    it.each<[string, () => Promise<string>]>([
      ['an unknown key', () => Promise.resolve(`oct_live_${'A'.repeat(32)}`)],
      [
        'an expired key',
        async () =>
          (await seedKey({ name: 'Expired', expiresIn: '30d', createdAt: at(-30 * DAY_MS - 1) }))
            .key,
      ],
      [
        'a revoked key',
        async () => {
          const response = await withBearer(
            http().delete(`/v1/settings/api-keys/${zapier.id}`),
            loginToken,
          )
          expect(response.status).toBe(204)
          return zapier.key
        },
      ],
    ])('A5 — %s gets 401 before any JSON-RPC', async (_case, badKey) => {
      const response = await initialize(await badKey())

      expect(response.status).toBe(401)
      expect((response.body as { message: unknown }).message).toBe(INVALID_API_KEY_MESSAGE)
    })

    it.each<[string, () => Promise<request.Response>]>([
      ['no Authorization header', async () => initialize(null)],
      [
        'a Basic Authorization header',
        async () => initialize(null).set('Authorization', 'Basic abc'),
      ],
      ...INVALID_TOKENS.map(
        ([name, token]) =>
          [name, async () => initialize(await token())] as [
            string,
            () => Promise<request.Response>,
          ],
      ),
      ["diego's login token", async () => initialize(loginToken)],
    ])('A6 — %s gets 401 "Unauthorized"', async (_case, send) => {
      const response = await send()

      expect(response.status).toBe(401)
      expect((response.body as { message: unknown }).message).toBe('Unauthorized')
    })

    it.each([
      ['GET', () => http().get('/v1/mcp')],
      ['DELETE', () => http().delete('/v1/mcp')],
    ])('A7 — %s /v1/mcp gets 405', async (_method, pending) => {
      const response = await withBearer(
        pending().set('Accept', 'application/json, text/event-stream'),
        zapier.key,
      )

      expect(response.status).toBe(405)
    })
  })

  describe('B — discovering tools', () => {
    it('B1 — a key sees every tool', async () => {
      const { tools } = resultOf<{ tools: Tool[] }>(await rpc('tools/list'))

      expect(tools.map((tool) => tool.name)).toEqual(TOOLS)
      for (const tool of tools) {
        expect(tool.description, tool.name).toEqual(expect.stringMatching(/\S/))
        expect(tool.inputSchema.type, tool.name).toBe('object')
      }
    })

    it('names the unit of calories, every nutrient and water in the food and log tools', async () => {
      const { tools } = resultOf<{ tools: Tool[] }>(await rpc('tools/list'))
      const units =
        'Calories are in kcal, sodium in mg, every other nutrient in g, and water in US fluid ounces.'

      for (const name of [
        'get_daily_log',
        'log_food',
        'get_food_entry',
        'update_food_entry',
        'get_product',
      ]) {
        expect(tools.find((tool) => tool.name === name)?.description, name).toContain(units)
      }
    })

    it('publishes the numeric quantity range for logging and updating food', async () => {
      const { tools } = resultOf<{ tools: Tool[] }>(await rpc('tools/list'))
      const quantity = { type: 'number', minimum: 0.01, maximum: 20 }

      for (const name of ['log_food', 'update_food_entry']) {
        expect(tools.find((tool) => tool.name === name)?.inputSchema).toMatchObject({
          properties: { quantity },
        })
      }
      expect(tools.find((tool) => tool.name === 'log_food')?.description).toContain(
        'up to two decimal places (0.5 for half a serving)',
      )
    })

    it.each([
      ['daily-log:read', ['get_daily_log']],
      ['food-entries:read', ['get_food_entry']],
      ['food-entries:write', ['delete_food_entry']],
      [
        'food-entries:write serving-sizes:write',
        ['log_food', 'update_food_entry', 'delete_food_entry', 'create_serving_size'],
      ],
      [
        'water-entries:read water-entries:write',
        ['log_water', 'get_water_entry', 'update_water_entry', 'delete_water_entry'],
      ],
      ['serving-sizes:read', ['list_serving_sizes']],
    ])('B2 — a token with %s sees only %j', async (scope, tools) => {
      expect(await toolNames(await scopedToken(scope))).toEqual(tools)
    })

    it("B3 — calling a tool outside the token's scopes", async () => {
      const token = await scopedToken('daily-log:read')

      expect(await failed('log_water', { amount: 8 }, token)).toBe(INSUFFICIENT_SCOPE_MESSAGE)

      expect((await dailyLog()).entries).toEqual([])
    })

    it.each(['full', 'read', 'write'])(
      'B4 — discovery and execution agree for %s access',
      async (access) => {
        const { foodId, waterId } = await seedEntries(database, USERNAME)
        const calls = [
          ['get_daily_log', 'read', { date: DATE, timeZone: TIME_ZONE }],
          ['log_food', 'write', OATMEAL],
          ['get_food_entry', 'read', { id: foodId }],
          ['update_food_entry', 'write', { id: foodId, ...OATMEAL }],
          ['delete_food_entry', 'write', { id: foodId }],
          ['log_water', 'write', { amount: 8 }],
          ['get_water_entry', 'read', { id: waterId }],
          ['update_water_entry', 'write', { id: waterId, amount: 12 }],
          ['delete_water_entry', 'write', { id: waterId }],
          ['log_weight', 'write', { weight: 180, timeZone: TIME_ZONE }],
          ['get_weight_history', 'read', {}],
          ['list_serving_sizes', 'read', {}],
          ['create_serving_size', 'write', { name: '1 bowl' }],
          ['get_product', 'read', { barcode: NUTELLA_BARCODE }],
        ] as const
        const token =
          access === 'full'
            ? await exchange()
            : await scopedToken(
                API_SCOPES.filter((scope) => scope.endsWith(`:${access}`)).join(' '),
              )
        const names = await toolNames(token)
        expect(calls.map(([name]) => name)).toEqual(TOOLS)
        const products = fakeOpenFoodFacts()
        try {
          for (const [name, operation, args] of calls) {
            const allowed = access === 'full' || operation === access
            expect(names.includes(name), name).toBe(allowed)
            if (allowed) await succeeded(name, args, token)
            else expect(await failed(name, args, token), name).toBe(INSUFFICIENT_SCOPE_MESSAGE)
          }
        } finally {
          products.mockRestore()
        }
      },
    )

    it('B5 — log_food needs both writes before it can create a serving size', async () => {
      const token = await scopedToken(
        API_SCOPES.filter((scope) => scope !== 'serving-sizes:write').join(' '),
      )
      expect(await toolNames(token)).not.toContain('log_food')
      expect(await failed('log_food', OATMEAL, token)).toBe(INSUFFICIENT_SCOPE_MESSAGE)
      expect(await servingSizes()).toEqual([])
      expect((await dailyLog()).entries).toEqual([])
    })
  })

  describe('C — daily log', () => {
    it('C1 — reading a day returns what GET /v1/daily-log returns', async () => {
      await seedEntries(database, USERNAME)

      const log = await succeeded('get_daily_log', { date: DATE, timeZone: TIME_ZONE })

      expect(log).toEqual(await dailyLog())
      expect(log).toHaveProperty('goals')
      expect(log).toHaveProperty('totals')
    })

    it('C2 — the day follows the given time zone', async () => {
      await seedWaterEntry(database, {
        username: USERNAME,
        loggedAt: new Date('2026-10-27T03:30:00Z'),
        amount: 8,
      })

      const log = (await succeeded('get_daily_log', {
        date: DATE,
        timeZone: TIME_ZONE,
      })) as DailyLog

      expect(log.totals.water).toBe(8)
    })

    it('C3 — an empty day', async () => {
      const log = (await succeeded('get_daily_log', {
        date: '2026-10-25',
        timeZone: TIME_ZONE,
      })) as DailyLog

      expect(log.entries).toEqual([])
      expect(log.totals.calories).toBe(0)
      expect(log.goals).toEqual(DEFAULT_DAILY_GOALS)
    })

    it("C4 — ana's entries never show in diego's log", async () => {
      await seedEntries(database, OTHER_USERNAME)

      const log = (await succeeded('get_daily_log', {
        date: DATE,
        timeZone: TIME_ZONE,
      })) as DailyLog

      expect(log.entries).toEqual([])
    })

    it.each([
      ['a date that is not YYYY-MM-DD', { date: '26/10/2026', timeZone: TIME_ZONE }],
      ['a date that does not exist', { date: '2026-02-30', timeZone: TIME_ZONE }],
      ['an unknown time zone', { date: DATE, timeZone: 'Mars/Olympus' }],
    ])('C5 — %s is a tool error with the REST message', async (_case, input) => {
      const text = await failed('get_daily_log', input)

      for (const message of messagesOf(dayQuerySchema, input)) expect(text).toContain(message)
    })
  })

  describe('D — food entries', () => {
    it('D1 — logging food with a serving size name, per serving', async () => {
      const entry = await succeeded('log_food', OATMEAL)

      expect(entry).toMatchObject({
        type: 'food',
        name: 'Oatmeal',
        servingSize: '1 cup',
        quantity: 2,
        calories: 300,
        protein: 10,
        loggedAt: NOW.toISOString(),
      })
      expect((await dailyLog()).entries).toEqual([entry])
      expect((await servingSizes()).map((size) => size.name)).toEqual(['1 cup'])
    })

    it.each([
      [0.01, 1.5, 0.12],
      [0.5, 75, 6],
      [1.5, 225, 18],
      [2.62, 393, 31.44],
      [20, 3000, 240],
    ])('logs quantity %s with totals %s kcal and %s g', async (quantity, calories, protein) => {
      const entry = await succeeded('log_food', { ...OATMEAL, quantity, protein: 12 })

      expect(entry).toMatchObject({ quantity, calories, protein })
      expect((await dailyLog()).entries).toEqual([entry])
      expect(await succeeded('get_food_entry', { id: entry['id'] })).toMatchObject({
        quantity,
        calories: 150,
        protein: 12,
      })
    })

    it('D2 — an existing serving size is reused after normalizing', async () => {
      const response = await withBearer(
        http().post('/v1/serving-sizes').send({ name: '1 cup' }),
        loginToken,
      )
      expect(response.status).toBe(201)
      const cup = response.body as ServingSize

      const entry = await succeeded('log_food', { ...OATMEAL, servingSize: '  1   cup ' })

      expect(entry['servingSize']).toBe('1 cup')
      expect(await servingSizes()).toEqual([cup])
    })

    it('D3 — logging on another day', async () => {
      const entry = await succeeded('log_food', {
        ...OATMEAL,
        loggedAt: '2026-10-25T12:00:00-04:00',
      })

      expect(entry['loggedAt']).toBe('2026-10-25T16:00:00.000Z')
    })

    it('D4 — reading one entry, per serving', async () => {
      const { id } = await succeeded('log_food', OATMEAL)

      const entry = await succeeded('get_food_entry', { id })

      expect(entry).toEqual(await restBody(http().get(`/v1/food-entries/${String(id)}`)))
      expect(entry['calories']).toBe(150)
    })

    it('D5 — updating an entry replaces its fields and keeps its time', async () => {
      const { foodId } = await seedEntries(database, USERNAME)

      const entry = await succeeded('update_food_entry', {
        id: foodId,
        name: 'Porridge',
        servingSize: '1 bowl',
        quantity: 1.5,
        calories: 200,
      })

      expect(entry).toMatchObject({
        id: foodId,
        name: 'Porridge',
        servingSize: '1 bowl',
        quantity: 1.5,
        calories: 300,
        loggedAt: '2026-10-26T13:00:00.000Z',
      })
    })

    it('D6 — deleting an entry', async () => {
      const { foodId } = await seedEntries(database, USERNAME)

      expect(await succeeded('delete_food_entry', { id: foodId })).toEqual({
        id: foodId,
        deleted: true,
      })

      const names = (await dailyLog()).entries.map((entry) => entry.type)
      expect(names).toEqual(['water'])
    })

    it.each<[string, object, ZodType, unknown]>([
      ['a blank name', { name: '   ' }, foodEntrySchema.shape.name, '   '],
      [
        'a name over the maximum',
        { name: 'a'.repeat(MAX_FOOD_NAME_LENGTH + 1) },
        foodEntrySchema.shape.name,
        'a'.repeat(MAX_FOOD_NAME_LENGTH + 1),
      ],
      ['a blank serving size', { servingSize: '  ' }, servingSizeSchema.shape.name, '  '],
      [
        'calories over the maximum',
        { calories: MAX_PER_SERVING + 1 },
        foodEntrySchema.shape.calories,
        MAX_PER_SERVING + 1,
      ],
      ['calories with three decimals', { calories: 1.255 }, foodEntrySchema.shape.calories, 1.255],
    ])('D7 — %s is a tool error with the shared message', async (_case, change, schema, value) => {
      const text = await failed('log_food', { ...OATMEAL, ...change })

      for (const message of messagesOf(schema, value)) expect(text).toContain(message)
      expect((await dailyLog()).entries).toEqual([])
    })

    it.each([
      [0, '>=0.01'],
      [2.625, 'Can have two decimals'],
      [20.01, '<=20'],
      [21, '<=20'],
    ])('returns an MCP tool error for quantity %s with %s', async (quantity, message) => {
      expect(await failed('log_food', { ...OATMEAL, quantity })).toContain(message)
      expect((await dailyLog()).entries).toEqual([])

      const { foodId } = await seedEntries(database, USERNAME)
      const before = await dailyLog()
      expect(await failed('update_food_entry', { ...OATMEAL, id: foodId, quantity })).toContain(
        message,
      )
      expect(await dailyLog()).toEqual(before)
    })
  })

  describe('E — water entries', () => {
    it('E1 — logging water in US fl oz', async () => {
      const entry = await succeeded('log_water', { amount: 8 })

      expect(entry).toMatchObject({ type: 'water', amount: 8, loggedAt: NOW.toISOString() })
      expect((await dailyLog()).entries).toEqual([entry])
    })

    it('E1b — a retry with the same requestId logs food and water once', async () => {
      const requestId = '0b7f5a3e-6c1d-4f0a-9d53-2f1c8f0f3b11'
      const food = await succeeded('log_food', { ...OATMEAL, requestId })
      const water = await succeeded('log_water', { amount: 8, requestId })

      expect(await succeeded('log_food', { ...OATMEAL, requestId })).toEqual(food)
      expect(await succeeded('log_water', { amount: 8, requestId })).toEqual(water)
      expect((await dailyLog()).entries).toHaveLength(2)
    })

    it('reports deleted requests per entry type and leaves the day empty', async () => {
      const requestId = '0b7f5a3e-6c1d-4f0a-9d53-2f1c8f0f3b11'
      const food = { ...OATMEAL, requestId }
      const water = { amount: 8, requestId }
      const loggedFood = await succeeded('log_food', food)

      await succeeded('delete_food_entry', { id: loggedFood['id'] })
      expect(await failed('log_food', food)).toBe(ENTRY_DELETED_MESSAGE)
      const loggedWater = await succeeded('log_water', water)
      await succeeded('delete_water_entry', { id: loggedWater['id'] })
      expect(await failed('log_water', water)).toBe(ENTRY_DELETED_MESSAGE)
      expect((await dailyLog()).entries).toEqual([])
    })

    it('E2 — logging water on another day', async () => {
      const entry = await succeeded('log_water', {
        amount: 8,
        loggedAt: '2026-10-25T12:00:00-04:00',
      })

      expect(entry['loggedAt']).toBe('2026-10-25T16:00:00.000Z')
    })

    it('E3 — reading, updating and deleting water', async () => {
      const { waterId } = await seedEntries(database, USERNAME)

      expect(await succeeded('get_water_entry', { id: waterId })).toEqual(
        await restBody(http().get(`/v1/water-entries/${waterId}`)),
      )

      expect(await succeeded('update_water_entry', { id: waterId, amount: 12 })).toMatchObject({
        id: waterId,
        amount: 12,
        loggedAt: '2026-10-26T13:00:00.000Z',
      })

      expect(await succeeded('delete_water_entry', { id: waterId })).toEqual({
        id: waterId,
        deleted: true,
      })
      expect((await dailyLog()).entries.map((entry) => entry.type)).toEqual(['food'])
    })

    it.each([
      ['no amount', 0],
      ['an amount over the maximum', MAX_WATER_AMOUNT + 1],
      ['an amount with two decimals', 8.25],
    ])('E4 — %s is a tool error with the shared message', async (_case, amount) => {
      const text = await failed('log_water', { amount })

      for (const message of messagesOf(waterEntrySchema.shape.amount, amount)) {
        expect(text).toContain(message)
      }
      expect((await dailyLog()).entries).toEqual([])
    })
  })

  describe('F — serving sizes', () => {
    it('F1 — listing serving sizes', async () => {
      const anaToken = await accessTokenFor(app, OTHER_USERNAME, PASSWORD)
      for (const [name, bearer] of [
        ['1 cup', loginToken],
        ['1 slice', loginToken],
        ['1 bowl', anaToken],
      ] as const) {
        const response = await withBearer(http().post('/v1/serving-sizes').send({ name }), bearer)
        expect(response.status).toBe(201)
      }

      const result = await succeeded('list_serving_sizes', {})

      expect(result).toEqual({ servingSizes: await servingSizes() })
      expect((result['servingSizes'] as ServingSize[]).map((size) => size.name)).not.toContain(
        '1 bowl',
      )
    })

    it('F2 — creating a serving size, or getting the existing one', async () => {
      const created = await succeeded('create_serving_size', { name: ' 1   cup ' })
      expect(created).toEqual({ id: expect.any(Number) as unknown, name: '1 cup' })

      expect(await succeeded('create_serving_size', { name: '1 cup' })).toEqual(created)

      expect(await servingSizes()).toEqual([created])
    })
  })

  describe('G — ownership and missing entries', () => {
    const MISSING_ID = 999_999

    type Ids = Awaited<ReturnType<typeof seedEntries>>

    it.each<[string, string, (ids: Ids) => object]>([
      ["ana's", 'get_food_entry', ({ foodId }) => ({ id: foodId })],
      [
        "ana's",
        'update_food_entry',
        ({ foodId }) => ({
          id: foodId,
          name: 'Apple',
          servingSize: '1 cup',
          quantity: 1,
          calories: 95,
        }),
      ],
      ["ana's", 'delete_food_entry', ({ foodId }) => ({ id: foodId })],
      ["ana's", 'get_water_entry', ({ waterId }) => ({ id: waterId })],
      ["ana's", 'update_water_entry', ({ waterId }) => ({ id: waterId, amount: 8 })],
      ["ana's", 'delete_water_entry', ({ waterId }) => ({ id: waterId })],
      ['a missing', 'get_food_entry', () => ({ id: MISSING_ID })],
      ['a missing', 'get_water_entry', () => ({ id: MISSING_ID })],
    ])('G1 — %s entry in %s answers like a missing one', async (_whose, tool, args) => {
      const ids = await seedEntries(database, OTHER_USERNAME)
      const anaToken = await accessTokenFor(app, OTHER_USERNAME, PASSWORD)
      const before = await dailyLog(DATE, anaToken)

      expect(await failed(tool, args(ids))).toBe(ENTRY_NOT_FOUND_MESSAGE)

      expect(await dailyLog(DATE, anaToken)).toEqual(before)
    })
  })

  describe('weight', () => {
    type WeightHistory = { entries: { date: string; weight: number; trend: number }[] } & Record<
      string,
      unknown
    >

    const weightHistory = async (bearer = loginToken) =>
      (await restBody(http().get('/v1/weight-history'), bearer)) as WeightHistory

    const restLogWeight = async (weight: number, date: string, bearer = loginToken) => {
      const response = await withBearer(
        http().post('/v1/weight-entries').send({ weight, date, timeZone: TIME_ZONE }),
        bearer,
      )
      expect(response.status).toBe(200)
    }

    it('M1 — a token with weight-entries:read sees get_weight_history and not log_weight', async () => {
      expect(await toolNames(await scopedToken('weight-entries:read'))).toEqual([
        'get_weight_history',
      ])
    })

    it('M2 — a token with weight-entries:write sees log_weight', async () => {
      expect(await toolNames(await scopedToken('weight-entries:write'))).toEqual(['log_weight'])
    })

    it('M3 — no tool changes the weight goal or deletes a weight', async () => {
      const names = await toolNames(await scopedToken(API_SCOPES.join(' ')))

      expect(names.filter((name) => name.includes('weight'))).toEqual([
        'log_weight',
        'get_weight_history',
      ])
    })

    it("M4 — log_weight without a date logs today's weight in the given time zone", async () => {
      expect(await succeeded('log_weight', { weight: 179.4, timeZone: TIME_ZONE })).toEqual({
        date: DATE,
        weight: 179.4,
      })
      expect((await weightHistory()).entries).toEqual([{ date: DATE, weight: 179.4, trend: 179.4 }])
    })

    it("M5 — log_weight again the same day replaces today's weight", async () => {
      await succeeded('log_weight', { weight: 179.4, timeZone: TIME_ZONE })

      await succeeded('log_weight', { weight: 178.6, timeZone: TIME_ZONE })

      expect((await weightHistory()).entries).toEqual([{ date: DATE, weight: 178.6, trend: 178.6 }])
    })

    it('M6 — log_weight logs the weight of a past day', async () => {
      expect(
        await succeeded('log_weight', { weight: 175, date: '2026-10-23', timeZone: TIME_ZONE }),
      ).toEqual({ date: '2026-10-23', weight: 175 })

      expect((await weightHistory()).entries).toEqual([
        { date: '2026-10-23', weight: 175, trend: 175 },
      ])
    })

    it("M7 — log_weight on a past day already logged replaces that day's weight", async () => {
      await restLogWeight(175, '2026-10-23')

      await succeeded('log_weight', { weight: 174.5, date: '2026-10-23', timeZone: TIME_ZONE })

      expect((await weightHistory()).entries).toEqual([
        { date: '2026-10-23', weight: 174.5, trend: 174.5 },
      ])
    })

    it('M8 — log_weight on tomorrow is a tool error and logs nothing', async () => {
      await failed('log_weight', { weight: 179.4, date: '2026-10-27', timeZone: TIME_ZONE })

      expect((await weightHistory()).entries).toEqual([])
    })

    it.each([
      ['a weight under 50', 49.9],
      ['a weight over 999', 1000],
      ['a weight with two decimals', 179.45],
    ])('M9 — %s is a tool error and logs nothing', async (_case, weight) => {
      await failed('log_weight', { weight, timeZone: TIME_ZONE })

      expect((await weightHistory()).entries).toEqual([])
    })

    it('M10 — get_weight_history answers what the page shows, as GET /v1/weight-history does', async () => {
      const response = await withBearer(
        http()
          .put('/v1/settings/weight-goal')
          .send({ startWeight: 180, goalWeight: 150, date: '2026-09-01' }),
        loginToken,
      )
      expect(response.status).toBe(200)
      await restLogWeight(175, '2026-10-01')
      await restLogWeight(170.8, DATE)

      const history = await succeeded('get_weight_history', {})

      expect(history).toEqual(await weightHistory())
      expect(history).toEqual({
        entries: [
          { date: '2026-10-01', weight: 175, trend: 175 },
          { date: DATE, weight: 170.8, trend: 170.8 },
        ],
        goal: { startWeight: 180, goalWeight: 150, startDate: '2026-09-01' },
        stats: { current: 170.8, lost: 9.2, toGo: 20.8, progress: 31 },
      })
    })

    it('M11 — get_weight_history answers the weights of a range, with their trend', async () => {
      await restLogWeight(180, '2026-10-06')
      await restLogWeight(178, '2026-10-16')
      await restLogWeight(176, '2026-10-20')

      const history = (await succeeded('get_weight_history', {
        from: '2026-10-16',
        to: DATE,
      })) as WeightHistory

      expect(history.entries).toEqual([
        { date: '2026-10-16', weight: 178, trend: 178 },
        { date: '2026-10-20', weight: 176, trend: 177 },
      ])
    })

    it('M12 — without a goal, get_weight_history answers no goal and no figures that need one', async () => {
      await restLogWeight(179.4, DATE)

      const history = await succeeded('get_weight_history', {})

      expect(history['goal']).toBeNull()
      expect(history['stats']).toEqual({ current: 179.4, lost: null, toGo: null, progress: null })
    })

    it("M13 — ana's weights never show in diego's history", async () => {
      const anaToken = await accessTokenFor(app, OTHER_USERNAME, PASSWORD)
      await restLogWeight(140, DATE, anaToken)

      const history = (await succeeded('get_weight_history', {})) as WeightHistory

      expect(history.entries).toEqual([])
    })
  })

  describe('get_product', () => {
    let fetch: FakeFetch

    beforeEach(() => {
      fetch = fakeOpenFoodFacts()
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('F1 — get_product is listed last, for tokens with "products:read"', async () => {
      const { tools } = resultOf<{ tools: Tool[] }>(await rpc('tools/list'))

      const tool = tools.at(-1) as Tool & {
        inputSchema: { properties?: Record<string, { type?: string }>; required?: string[] }
      }
      expect(tool.name).toBe('get_product')
      expect(tool.inputSchema.properties?.['barcode']?.type).toBe('string')
      expect(tool.inputSchema.required).toEqual(['barcode'])
      expect(tool.description).toContain('log_food')
      expect(tool.description).toContain('null')
      expect(await toolNames(await scopedToken('products:read'))).toEqual(['get_product'])
    })

    it('F2 — get_product answers the same model as the API', async () => {
      expect(await succeeded('get_product', { barcode: NUTELLA_BARCODE })).toEqual(NUTELLA_PRODUCT)
    })

    it.each<[string, () => void, string, () => string]>([
      ['an invalid barcode', () => undefined, '1234567', () => INVALID_BARCODE_MESSAGE],
      [
        'a product Open Food Facts does not have',
        () => undefined,
        '12345670',
        () => PRODUCT_NOT_FOUND_MESSAGE,
      ],
      [
        'Open Food Facts answering 500',
        () => fetch.mockResolvedValue(new Response('', { status: 500 })),
        NUTELLA_BARCODE,
        () => GENERIC_ERROR_MESSAGE,
      ],
    ])('F3 — %s comes back as a tool error', async (_case, arrange, barcode, message) => {
      arrange()

      expect(await failed('get_product', { barcode })).toBe(message())
    })

    it.each([{}, { barcode: null }, { barcode: Number(NUTELLA_BARCODE) }])(
      'F4 — get_product with %j comes back as an invalid barcode',
      async (args) => {
        expect(await failed('get_product', args)).toBe(INVALID_BARCODE_MESSAGE)
        expect(fetch).not.toHaveBeenCalled()
      },
    )

    it('F5 — a token without "products:read" neither lists nor runs get_product', async () => {
      const token = await scopedToken(
        API_SCOPES.filter((scope) => scope !== 'products:read').join(' '),
      )

      expect(await toolNames(token)).not.toContain('get_product')
      expect(await failed('get_product', { barcode: NUTELLA_BARCODE }, token)).toBe(
        INSUFFICIENT_SCOPE_MESSAGE,
      )
      expect(fetch).not.toHaveBeenCalled()
    })
  })
})
