import {
  type FoodLogEntry,
  MAX_FOOD_NAME_LENGTH,
  MAX_PER_SERVING,
} from '@open-calorie-tracker/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { foodEntries } from '../src/db/schema.js'
import { seedUser } from '../src/db/seed.js'
import { INVALID_TOKENS, type TestApp, accessTokenFor, createTestApp, withBearer } from './app.js'

const USERNAME = 'diego'
const OTHER_USERNAME = 'ana'
const PASSWORD = 'correct-horse-battery-staple'

const TIME_ZONE = 'America/New_York'

const todayInNewYork = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date())

type DailyLog = { entries: FoodLogEntry[]; totals: Record<string, number> }

describe('food entries (e2e)', () => {
  let app: TestApp
  let database: Database
  let token: string
  let servingSizeId: number

  beforeEach(async () => {
    app = await createTestApp()
    database = app.get(Database)
    await seedUser(database, { username: USERNAME, password: PASSWORD })
    await seedUser(database, { username: OTHER_USERNAME, password: PASSWORD })
    token = await accessTokenFor(app, USERNAME, PASSWORD)
    servingSizeId = await createServingSize('1 cup (245 g)', token)
  })

  afterEach(async () => {
    await app.close()
  })

  const createServingSize = async (name: string, bearer: string) => {
    const response = await withBearer(
      request(app.getHttpServer()).post('/v1/serving-sizes').send({ name }),
      bearer,
    )
    expect(response.status).toBe(201)
    return (response.body as { id: number }).id
  }

  type Bearer = string | null | undefined

  const withToken = (pending: request.Test, bearer: Bearer) =>
    withBearer(pending, bearer === undefined ? token : bearer)

  const create = (body: object, bearer?: Bearer) =>
    withToken(request(app.getHttpServer()).post('/v1/food-entries').send(body), bearer)

  const update = (id: number | string, body: object, bearer?: Bearer) =>
    withToken(request(app.getHttpServer()).patch(`/v1/food-entries/${id}`).send(body), bearer)

  const remove = (id: number | string, bearer?: Bearer) =>
    withToken(request(app.getHttpServer()).delete(`/v1/food-entries/${id}`), bearer)

  const get = (id: number | string, bearer?: Bearer) =>
    withToken(request(app.getHttpServer()).get(`/v1/food-entries/${id}`), bearer)

  const dailyLog = async (date = todayInNewYork()) => {
    const response = await withBearer(
      request(app.getHttpServer()).get('/v1/daily-log').query({ date, timeZone: TIME_ZONE }),
      token,
    )
    expect(response.status).toBe(200)
    return response.body as DailyLog
  }

  const storedEntries = () => database.db.select().from(foodEntries)

  const theirEntryId = async () => {
    const theirToken = await accessTokenFor(app, OTHER_USERNAME, PASSWORD)
    const theirs = await createServingSize('1 cup (245 g)', theirToken)
    return (
      (await create({ ...greekYogurt(), servingSizeId: theirs }, theirToken)).body as FoodLogEntry
    ).id
  }

  const greekYogurt = () => ({
    name: 'Greek yogurt with honey',
    servingSizeId,
    quantity: 3,
    calories: 180.33,
    protein: 12.02,
    carbohydrate: 20,
    fat: 4,
    fiber: 0,
    sugar: 18,
    sodium: 85.5,
  })

  it('creates an entry at the current time with 201, multiplied by the quantity', async () => {
    const before = Date.now()

    const response = await create(greekYogurt())

    const after = Date.now()
    expect(response.status).toBe(201)
    const entry = response.body as FoodLogEntry
    expect(entry).toEqual({
      id: expect.any(Number) as unknown,
      type: 'food',
      loggedAt: expect.any(String) as unknown,
      name: 'Greek yogurt with honey',
      source: 'manual',
      servingSize: '1 cup (245 g)',
      quantity: 3,
      calories: 540.99,
      protein: 36.06,
      carbohydrate: 60,
      fat: 12,
      fiber: 0,
      sugar: 54,
      sodium: 256.5,
      perServing: {
        calories: 180.33,
        protein: 12.02,
        carbohydrate: 20,
        fat: 4,
        fiber: 0,
        sugar: 18,
        sodium: 85.5,
      },
    })
    expect(Date.parse(entry.loggedAt)).toBeGreaterThanOrEqual(before)
    expect(Date.parse(entry.loggedAt)).toBeLessThanOrEqual(after)
    expect((await dailyLog()).entries).toEqual([entry])
  })

  it.each([
    [0.01, 1.5, 0.12],
    [0.5, 75, 6],
    [1.5, 225, 18],
    [2.62, 393, 31.44],
    [20, 3000, 240],
  ])(
    'creates and edits quantity %s with totals %s kcal and %s g',
    async (quantity, calories, protein) => {
      const input = { name: 'Yogurt', servingSizeId, quantity, calories: 150, protein: 12 }

      const created = await create(input)
      expect(created.status).toBe(201)
      const { id } = created.body as FoodLogEntry
      expect(created.body).toMatchObject({ quantity, calories, protein })
      expect((await get(id)).body).toMatchObject(input)

      const updated = await update(id, { ...input, name: 'Greek yogurt' })
      expect(updated.status).toBe(200)
      expect(updated.body).toMatchObject({ name: 'Greek yogurt', quantity, calories, protein })
      expect((await dailyLog()).entries).toEqual([
        expect.objectContaining({ id, name: 'Greek yogurt', quantity, calories, protein }),
      ])
    },
  )

  describe('retries', () => {
    const requestId = '0b7f5a3e-6c1d-4f0a-9d53-2f1c8f0f3b11'

    it('creates one entry for a request that is sent twice', async () => {
      const first = await create({ ...greekYogurt(), requestId })
      const second = await create({ ...greekYogurt(), requestId })

      expect(second.status).toBe(201)
      expect(second.body).toEqual(first.body)
      expect((await dailyLog()).entries).toEqual([first.body])
    })

    it('creates one entry when the same request arrives twice at the same time', async () => {
      const send = () => create({ ...greekYogurt(), requestId })

      const [first, second] = await Promise.all([send(), send()])

      expect(second.body).toEqual(first.body)
      expect(await storedEntries()).toHaveLength(1)
    })

    it('rejects concurrent retries after deletion and leaves the day empty', async () => {
      const input = { ...greekYogurt(), requestId, loggedAt: '2026-10-24T13:00:00Z' }
      const first = await create(input)
      expect(first.status).toBe(201)
      expect((await remove((first.body as FoodLogEntry).id)).status).toBe(204)

      const retries = await Promise.all([create(input), create({ ...input, calories: 77 })])

      expect(retries.map(({ status }) => status)).toEqual([410, 410])
      expect((await dailyLog('2026-10-24')).entries).toEqual([])
    })

    it('keeps the values of the first request that arrives', async () => {
      const send = (calories: number) =>
        create({ ...greekYogurt(), quantity: 1, calories, requestId })

      const first = await send(100)
      const retry = await send(300)

      expect(retry.status).toBe(201)
      expect(retry.body).toEqual(first.body)
      expect((await dailyLog()).entries).toEqual([expect.objectContaining({ calories: 100 })])
    })

    it('creates an entry for each request, with or without an id', async () => {
      await create(greekYogurt())
      await create(greekYogurt())
      await create({ ...greekYogurt(), requestId })

      expect(await storedEntries()).toHaveLength(3)
    })

    it('does not mix up users that send the same request id', async () => {
      const theirToken = await accessTokenFor(app, OTHER_USERNAME, PASSWORD)
      const theirs = await createServingSize('1 cup (245 g)', theirToken)

      const mine = await create({ ...greekYogurt(), requestId })
      await create({ ...greekYogurt(), servingSizeId: theirs, requestId }, theirToken)

      expect(await storedEntries()).toHaveLength(2)
      expect((await dailyLog()).entries).toEqual([mine.body])
    })

    it('rejects a request id that is not a UUID', async () => {
      expect((await create({ ...greekYogurt(), requestId: 'not-a-uuid' })).status).toBe(400)
    })
  })

  it('creates on the selected historical day and edits without moving it', async () => {
    const response = await create({ ...greekYogurt(), loggedAt: '2020-01-01T20:30:00-05:00' })

    expect(response.status).toBe(201)
    const created = response.body as FoodLogEntry
    expect(created.loggedAt).toBe('2020-01-02T01:30:00.000Z')
    const historical = await dailyLog('2020-01-01')
    expect(historical.entries).toEqual([created])
    expect(historical.totals).toEqual(expect.objectContaining({ calories: 540.99, foodEntries: 1 }))
    expect((await dailyLog('2020-01-02')).entries).toEqual([])
    expect((await dailyLog()).entries).toEqual([])

    const edited = await update(created.id, { ...greekYogurt(), quantity: 2 })
    expect(edited.status).toBe(200)
    expect(edited.body).toEqual({
      ...created,
      quantity: 2,
      calories: 360.66,
      protein: 24.04,
      carbohydrate: 40,
      fat: 8,
      fiber: 0,
      sugar: 36,
      sodium: 171,
    })
    expect((await dailyLog('2020-01-01')).entries).toEqual([edited.body])
  })

  it.each([
    'not-a-date',
    '2020-02-30T12:00:00Z',
    '2020-01-01',
    '2020-01-01T12:00:00',
    '',
    null,
    123,
  ])(
    'rejects invalid creation timestamp %j without changing the log or consuming an id',
    async (loggedAt) => {
      const first = (await create(greekYogurt())).body as FoodLogEntry
      const before = await dailyLog()
      const response = await create({ ...greekYogurt(), loggedAt })
      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: [expect.any(String)],
      })
      expect(await dailyLog()).toEqual(before)
      const next = await create(greekYogurt())
      expect(next.status).toBe(201)
      expect((next.body as FoodLogEntry).id).toBe(first.id + 1)
    },
  )

  it('stores omitted nutrients as no data and accepts 0 kcal', async () => {
    const response = await create({
      name: 'Black coffee',
      servingSizeId,
      quantity: 2,
      calories: 0,
    })

    expect(response.status).toBe(201)
    expect(response.body).toEqual(
      expect.objectContaining({
        calories: 0,
        protein: null,
        carbohydrate: null,
        fat: null,
        fiber: null,
        sugar: null,
        sodium: null,
      }),
    )
    const { totals } = await dailyLog()
    expect(totals).toEqual(expect.objectContaining({ calories: 0, protein: 0, foodEntries: 1 }))
  })

  describe('PATCH /v1/food-entries/:id', () => {
    it('replaces the entry with 200, multiplied by the quantity, keeping its time and source', async () => {
      const created = (await create(greekYogurt())).body as FoodLogEntry

      const response = await update(created.id, {
        name: 'Skyr',
        servingSizeId,
        quantity: 2,
        calories: 100,
        protein: 10,
      })

      expect(response.status).toBe(200)
      const entry = response.body as FoodLogEntry
      expect(entry).toEqual({
        id: created.id,
        type: 'food',
        loggedAt: created.loggedAt,
        name: 'Skyr',
        source: 'manual',
        servingSize: '1 cup (245 g)',
        quantity: 2,
        calories: 200,
        protein: 20,
        carbohydrate: null,
        fat: null,
        fiber: null,
        sugar: null,
        sodium: null,
        perServing: {
          calories: 100,
          protein: 10,
          carbohydrate: null,
          fat: null,
          fiber: null,
          sugar: null,
          sodium: null,
        },
      })
      expect((await dailyLog()).entries).toEqual([entry])
    })

    it("moves the entry to another of the user's serving sizes", async () => {
      const created = (await create(greekYogurt())).body as FoodLogEntry
      const bowl = await createServingSize('1 bowl', token)

      const response = await update(created.id, { ...greekYogurt(), servingSizeId: bowl })

      expect(response.status).toBe(200)
      expect((response.body as FoodLogEntry).servingSize).toBe('1 bowl')
    })
  })

  describe('GET /v1/food-entries/:id', () => {
    const apple = () => ({
      name: 'Apple',
      servingSizeId,
      quantity: 3,
      calories: 95.33,
      protein: 0.5,
      carbohydrate: 25,
      fiber: 4.4,
      sugar: 19,
      sodium: 2,
    })

    const createApple = async () => {
      const response = await create({ ...apple(), loggedAt: '2026-10-31T13:05:00Z' })
      expect(response.status).toBe(201)
      return (response.body as FoodLogEntry).id
    }

    it('A1 — answers the entry per serving, as PATCH takes it', async () => {
      const id = await createApple()

      const response = await get(id)

      expect(response.status).toBe(200)
      expect(response.body).toStrictEqual({
        id,
        loggedAt: '2026-10-31T13:05:00.000Z',
        name: 'Apple',
        servingSizeId,
        servingSize: '1 cup (245 g)',
        quantity: 3,
        calories: 95.33,
        protein: 0.5,
        carbohydrate: 25,
        fat: null,
        fiber: 4.4,
        sugar: 19,
        sodium: 2,
      })
    })

    it('A2 — the body read, sent back to PATCH, leaves the entry as it was', async () => {
      const id = await createApple()
      const read = (await get(id)).body as object
      const logged = await dailyLog('2026-10-31')

      const response = await update(id, read)

      expect(response.status).toBe(200)
      expect((await get(id)).body).toEqual(read)
      expect(await dailyLog('2026-10-31')).toEqual(logged)
    })

    it.each([
      [3, 33.33],
      [3, 12.02],
      [7, 0.01],
      [20, 9999],
    ])(
      'A3 — a quantity of %s with %s g protein per serving answers it per serving, without floating point noise',
      async (quantity, protein) => {
        const { id } = (await create({ ...greekYogurt(), quantity, protein })).body as FoodLogEntry

        expect((await get(id)).body).toEqual(expect.objectContaining({ protein }))
      },
    )

    it('A4 — an entry with 0 kcal and no nutrients answers 0 and nulls', async () => {
      const { id } = (
        await create({ name: 'Water with lemon', servingSizeId, quantity: 1, calories: 0 })
      ).body as FoodLogEntry

      expect((await get(id)).body).toEqual(
        expect.objectContaining({
          calories: 0,
          protein: null,
          carbohydrate: null,
          fat: null,
          fiber: null,
          sugar: null,
          sodium: null,
        }),
      )
    })

    it('A5 — PATCH ignores the id, time and serving size name it is sent', async () => {
      const id = await createApple()
      const read = (await get(id)).body as object

      const response = await update(id, {
        ...read,
        name: 'Green apple',
        id: id + 1,
        loggedAt: '2020-01-03T12:00:00Z',
        servingSize: '1 bowl',
      })

      expect(response.status).toBe(200)
      expect((await get(id)).body).toEqual({ ...read, name: 'Green apple' })
      expect((await dailyLog('2020-01-03')).entries).toEqual([])
    })

    it.each([12.01, 12.02])(
      'A6 — half a serving logged with %s kcal and g of protein per serving answers them as logged',
      async (perServing) => {
        const { id } = (
          await create({
            name: 'Granola',
            servingSizeId,
            quantity: 0.5,
            calories: perServing,
            protein: perServing,
          })
        ).body as FoodLogEntry

        expect((await get(id)).body).toEqual(
          expect.objectContaining({ quantity: 0.5, calories: perServing, protein: perServing }),
        )
      },
    )

    it.each([12.01, 12.02])(
      'A7 — an entry changed to half a serving with %s kcal and g of protein per serving answers them as changed',
      async (perServing) => {
        const { id } = (await create(greekYogurt())).body as FoodLogEntry

        const response = await update(id, {
          ...greekYogurt(),
          quantity: 0.5,
          calories: perServing,
          protein: perServing,
        })

        expect(response.status).toBe(200)
        expect((await get(id)).body).toEqual(
          expect.objectContaining({ quantity: 0.5, calories: perServing, protein: perServing }),
        )
      },
    )
  })

  it('edits a rounded half serving from its label without changing water with the same id', async () => {
    const loggedAt = '2026-10-24T14:00:00Z'
    const half = { ...greekYogurt(), loggedAt, quantity: 0.5, calories: 12.01, protein: 12.02 }
    const created = await create(half).expect(201)
    const { id } = created.body as FoodLogEntry
    expect(created.body).toMatchObject({ calories: 6.01, protein: 6.01 })
    const water = await withToken(
      request(app.getHttpServer()).post('/v1/water-entries').send({ loggedAt, amount: 8 }),
      token,
    ).expect(201)
    expect(water.body).toMatchObject({ id, type: 'water' })
    const label = (await get(id).expect(200)).body as Record<string, unknown>
    await update(id, { ...label, quantity: 1.5 }).expect(200)
    const log = await dailyLog('2026-10-24')
    expect(log.entries).toContainEqual(water.body)
    expect(log.totals).toMatchObject({ calories: 18.02, protein: 18.03, foodEntries: 1, water: 8 })
  })

  describe('null nutrients', () => {
    const NUTRIENTS = ['protein', 'carbohydrate', 'fat', 'fiber', 'sugar', 'sodium'] as const

    it.each(NUTRIENTS)('C1 — PATCH with null %s stores it as no data', async (nutrient) => {
      const { id } = (await create(greekYogurt())).body as FoodLogEntry

      const response = await update(id, { ...greekYogurt(), [nutrient]: null })

      expect(response.status).toBe(200)
      expect((response.body as FoodLogEntry)[nutrient]).toBeNull()
      expect((await get(id)).body).toEqual(expect.objectContaining({ [nutrient]: null }))
      const [logged] = (await dailyLog()).entries
      expect(logged?.[nutrient]).toBeNull()
    })

    it('C2 — POST accepts null nutrients too', async () => {
      const response = await create({ ...greekYogurt(), fat: null })

      expect(response.status).toBe(201)
      expect((response.body as FoodLogEntry).fat).toBeNull()
    })

    it.each(['calories', 'name', 'servingSizeId', 'quantity'])(
      'C3 — PATCH with null %s is rejected with 400 and changes nothing',
      async (field) => {
        const { id } = (await create(greekYogurt())).body as FoodLogEntry
        const stored = await storedEntries()

        const response = await update(id, { ...greekYogurt(), [field]: null })

        expect(response.status).toBe(400)
        expect(await storedEntries()).toEqual(stored)
      },
    )
  })

  describe('DELETE /v1/food-entries/:id', () => {
    it('C1 — deletes her own entry with 204 and an empty body', async () => {
      const coffee = (
        await create({ name: 'Black coffee', servingSizeId, quantity: 1, calories: 2 })
      ).body as FoodLogEntry
      const { id } = (await create(greekYogurt())).body as FoodLogEntry

      const response = await remove(id)

      expect(response.status).toBe(204)
      expect(response.text).toBe('')
      expect((await dailyLog()).entries).toEqual([coffee])
    })

    const MISSING_ENTRIES = [
      ['an entry belonging to another user', theirEntryId],
      ['an id that does not exist', async () => 99_999],
      [
        'an entry already deleted',
        async () => {
          const { id } = (await create(greekYogurt())).body as FoodLogEntry
          expect((await remove(id)).status).toBe(204)
          return id
        },
      ],
    ] as const

    it.each(MISSING_ENTRIES)(
      'C2 — answers %s with 404 and deletes nothing',
      async (_case, missingId) => {
        const id = await missingId()
        await create(greekYogurt())
        const stored = await storedEntries()

        const response = await remove(id)

        expect(response.status).toBe(404)
        expect(await storedEntries()).toEqual(stored)
      },
    )

    it('C3 — answers an id that is not a number with 400', async () => {
      expect((await remove('abc')).status).toBe(400)
    })

    const MISSING_OR_INVALID_TOKENS: (readonly [string, () => Promise<string | null>])[] = [
      ['no token', () => Promise.resolve(null)],
      ...INVALID_TOKENS,
    ]

    it.each(MISSING_OR_INVALID_TOKENS)(
      'C4 — answers with %s with 401 and keeps the entry',
      async (_case, bearer) => {
        const { id } = (await create(greekYogurt())).body as FoodLogEntry
        const stored = await storedEntries()

        const response = await remove(id, await bearer())

        expect(response.status).toBe(401)
        expect(await storedEntries()).toEqual(stored)
      },
    )
  })

  describe('validation', () => {
    const INVALID_CHANGES = [
      ['an empty name', { name: '' }],
      ['a name that is too long', { name: 'a'.repeat(MAX_FOOD_NAME_LENGTH + 1) }],
      ['a missing serving size', { servingSizeId: undefined }],
      ['a serving size id sent as text', { servingSizeId: '7' }],
      ['a serving size that does not exist', { servingSizeId: 99_999 }],
      ['negative calories', { calories: -1 }],
      ['more calories than the maximum', { calories: MAX_PER_SERVING + 1 }],
      ['a nutrient with three decimals', { protein: 12.555 }],
      ['an unknown key', { source: 'manual' }],
    ] as const

    const theirServingSize = async () =>
      createServingSize('1 burrito', await accessTokenFor(app, OTHER_USERNAME, PASSWORD))

    it.each([
      [0, '>=0.01'],
      [2.625, 'Can have two decimals'],
      [20.01, '<=20'],
      [21, '<=20'],
    ])('rejects quantity %s with 400 and message containing %s', async (quantity, message) => {
      const response = await create({ ...greekYogurt(), quantity })

      expect(response.status).toBe(400)
      expect(response.body).toMatchObject({ message: [expect.stringContaining(message)] })
      expect(await storedEntries()).toEqual([])

      const { id } = (await create(greekYogurt())).body as FoodLogEntry
      const before = await storedEntries()
      const updated = await update(id, { ...greekYogurt(), quantity })

      expect(updated.status).toBe(400)
      expect(updated.body).toMatchObject({ message: [expect.stringContaining(message)] })
      expect(await storedEntries()).toEqual(before)
    })

    it.each(INVALID_CHANGES)(
      'rejects creating %s with 400 and stores nothing',
      async (_case, change) => {
        const response = await create({ ...greekYogurt(), ...change })

        expect(response.status).toBe(400)
        expect(await storedEntries()).toEqual([])
      },
    )

    it("rejects creating with another user's serving size with 400 and stores nothing", async () => {
      const response = await create({ ...greekYogurt(), servingSizeId: await theirServingSize() })

      expect(response.status).toBe(400)
      expect(await storedEntries()).toEqual([])
    })

    it.each(INVALID_CHANGES)(
      'rejects changing to %s with 400 and changes nothing',
      async (_case, change) => {
        const { id } = (await create(greekYogurt())).body as FoodLogEntry
        const stored = await storedEntries()

        const response = await update(id, { ...greekYogurt(), ...change })

        expect(response.status).toBe(400)
        expect(await storedEntries()).toEqual(stored)
      },
    )

    it("rejects changing to another user's serving size with 400 and changes nothing", async () => {
      const { id } = (await create(greekYogurt())).body as FoodLogEntry
      const stored = await storedEntries()

      const response = await update(id, {
        ...greekYogurt(),
        servingSizeId: await theirServingSize(),
      })

      expect(response.status).toBe(400)
      expect(await storedEntries()).toEqual(stored)
    })
  })

  describe("other users' entries and unknown ids", () => {
    it("answers PATCH on another user's entry with 404 and changes nothing", async () => {
      const theirToken = await accessTokenFor(app, OTHER_USERNAME, PASSWORD)
      const theirs = await createServingSize('1 cup (245 g)', theirToken)
      const { id } = (await create({ ...greekYogurt(), servingSizeId: theirs }, theirToken))
        .body as FoodLogEntry
      const stored = await storedEntries()

      const response = await update(id, greekYogurt())

      expect(response.status).toBe(404)
      expect(await storedEntries()).toEqual(stored)
    })

    it('answers PATCH on an id that does not exist with 404', async () => {
      expect((await update(99_999, greekYogurt())).status).toBe(404)
    })

    it('answers PATCH on an id that is not a number with 400', async () => {
      expect((await update('abc', greekYogurt())).status).toBe(400)
    })

    const UNREADABLE_IDS: [string, number, () => Promise<number | string>][] = [
      ["another user's entry", 404, theirEntryId],
      ['an id that does not exist', 404, () => Promise.resolve(99_999)],
      ['an id that is not a number', 400, () => Promise.resolve('abc')],
    ]

    it.each(UNREADABLE_IDS)('D1 — answers GET on %s with %i', async (_case, status, idOf) => {
      expect((await get(await idOf())).status).toBe(status)
    })
  })

  describe('authentication', () => {
    const requests = [
      ['POST', (bearer?: Bearer) => create(greekYogurt(), bearer)],
      ['PATCH', (bearer?: Bearer) => update(1, greekYogurt(), bearer)],
      ['GET', (bearer?: Bearer) => get(1, bearer)],
    ] as const

    it.each(requests)('rejects %s without a token with 401', async (_method, send) => {
      expect((await send(null)).status).toBe(401)
    })

    it.each(
      requests.flatMap(([method, send]) =>
        INVALID_TOKENS.map(
          ([invalidCase, invalid]) => [method, invalidCase, send, invalid] as const,
        ),
      ),
    )('rejects %s with %s with 401', async (_method, _case, send, invalid) => {
      expect((await send(await invalid())).status).toBe(401)
    })
  })
})
