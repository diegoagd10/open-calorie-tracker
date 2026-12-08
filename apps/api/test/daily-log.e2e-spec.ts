import { DEFAULT_DAILY_GOALS } from '@open-calorie-tracker/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { seedFoodEntry, seedUser, seedWaterEntry } from '../src/db/seed.js'
import { INVALID_TOKENS, type TestApp, accessTokenFor, createTestApp } from './app.js'

const USERNAME = 'diego'
const OTHER_USERNAME = 'ana'
const PASSWORD = 'correct-horse-battery-staple'

const DATE = '2026-10-24'
const TIME_ZONE = 'America/New_York'

const newYorkTime = (localDateTime: string) => new Date(`${localDateTime}-04:00`)

type Totals = Record<keyof typeof DEFAULT_DAILY_GOALS | 'foodEntries', number>
type Entry = { type: 'food' | 'water'; name?: string; loggedAt: string }
type DailyLog = {
  date: string
  timeZone: string
  goals: typeof DEFAULT_DAILY_GOALS
  totals: Totals
  entries: Entry[]
}

describe('GET /v1/daily-log (e2e)', () => {
  let app: TestApp
  let database: Database

  beforeEach(async () => {
    app = await createTestApp()
    database = app.get(Database)
    await seedUser(database, { username: USERNAME, password: PASSWORD })
    await seedUser(database, { username: OTHER_USERNAME, password: PASSWORD })
  })

  afterEach(async () => {
    await app.close()
  })

  const accessToken = (username = USERNAME) => accessTokenFor(app, username, PASSWORD)

  const getDailyLog = (token: string | undefined, query: Record<string, string>) => {
    const pending = request(app.getHttpServer()).get('/v1/daily-log').query(query)
    return token === undefined ? pending : pending.set('Authorization', `Bearer ${token}`)
  }

  const dailyLog = async (query = { date: DATE, timeZone: TIME_ZONE }) => {
    const response = await getDailyLog(await accessToken(), query)
    expect(response.status).toBe(200)
    return response.body as DailyLog
  }

  const tortillas = {
    username: USERNAME,
    loggedAt: newYorkTime('2026-10-24T10:53:00'),
    name: '2 tortillas de maíz',
    servingSize: '1 serving',
    quantity: 1,
    calories: 100,
    protein: 2.5,
    carbohydrate: 21,
    fat: 1.2,
    fiber: 3,
    sugar: 0.4,
    sodium: 20,
  }

  describe('authentication', () => {
    it('rejects a request without a token with 401', async () => {
      const response = await getDailyLog(undefined, { date: DATE, timeZone: TIME_ZONE })

      expect(response.status).toBe(401)
    })

    it.each(INVALID_TOKENS)('rejects %s with 401', async (_case, token) => {
      const response = await getDailyLog(await token(), { date: DATE, timeZone: TIME_ZONE })

      expect(response.status).toBe(401)
    })
  })

  describe('validation', () => {
    it.each([
      ['a missing date', { timeZone: TIME_ZONE }],
      ['a missing time zone', { date: DATE }],
      ['a date in another format', { date: '24-10-2026', timeZone: TIME_ZONE }],
      ['a date that does not exist', { date: '2026-02-30', timeZone: TIME_ZONE }],
      ['an unknown time zone', { date: DATE, timeZone: 'Mars/Olympus_Mons' }],
    ])('rejects %s with 400', async (_case, query) => {
      const response = await getDailyLog(await accessToken(), query)

      expect(response.status).toBe(400)
    })
  })

  it('echoes the requested date and time zone', async () => {
    const log = await dailyLog()

    expect(log.date).toBe(DATE)
    expect(log.timeZone).toBe(TIME_ZONE)
  })

  it('returns the default daily goals', async () => {
    expect((await dailyLog()).goals).toEqual(DEFAULT_DAILY_GOALS)
  })

  it('returns no entries and zero totals for an empty day', async () => {
    const log = await dailyLog()

    expect(log.entries).toEqual([])
    expect(log.totals).toEqual({
      calories: 0,
      protein: 0,
      carbohydrate: 0,
      fat: 0,
      fiber: 0,
      sugar: 0,
      sodium: 0,
      water: 0,
      foodEntries: 0,
    })
  })

  describe('entries', () => {
    it('returns a food entry with all its fields, its entry totals and its per-serving values', async () => {
      await seedFoodEntry(database, { ...tortillas, quantity: 1.5 })

      expect((await dailyLog()).entries).toEqual([
        {
          id: expect.any(Number) as unknown,
          type: 'food',
          loggedAt: '2026-10-24T14:53:00.000Z',
          name: '2 tortillas de maíz',
          source: 'manual',
          servingSize: '1 serving',
          quantity: 1.5,
          calories: 150,
          protein: 3.75,
          carbohydrate: 31.5,
          fat: 1.8,
          fiber: 4.5,
          sugar: 0.6,
          sodium: 30,
          perServing: {
            calories: 100,
            protein: 2.5,
            carbohydrate: 21,
            fat: 1.2,
            fiber: 3,
            sugar: 0.4,
            sodium: 20,
          },
        },
      ])
    })

    it('returns null for the nutrients a food entry has no data for', async () => {
      await seedFoodEntry(database, {
        username: USERNAME,
        loggedAt: newYorkTime('2026-10-24T09:00:00'),
        name: 'Café',
        servingSize: '1 cup',
        quantity: 2,
        calories: 2,
      })

      const none = {
        protein: null,
        carbohydrate: null,
        fat: null,
        fiber: null,
        sugar: null,
        sodium: null,
      }
      expect((await dailyLog()).entries).toEqual([
        expect.objectContaining({
          servingSize: '1 cup',
          quantity: 2,
          calories: 4,
          ...none,
          perServing: { calories: 2, ...none },
        }),
      ])
    })

    it('returns a water entry', async () => {
      await seedWaterEntry(database, {
        username: USERNAME,
        loggedAt: newYorkTime('2026-10-24T10:43:00'),
        amount: 16.9,
      })

      expect((await dailyLog()).entries).toEqual([
        {
          id: expect.any(Number) as unknown,
          type: 'water',
          loggedAt: '2026-10-24T14:43:00.000Z',
          amount: 16.9,
        },
      ])
    })

    it('sorts the entries newest first', async () => {
      await seedWaterEntry(database, {
        username: USERNAME,
        loggedAt: newYorkTime('2026-10-24T10:43:00'),
        amount: 16.9,
      })
      await seedFoodEntry(database, { ...tortillas, loggedAt: newYorkTime('2026-10-24T10:53:00') })
      await seedFoodEntry(database, {
        ...tortillas,
        name: 'Desayuno',
        loggedAt: newYorkTime('2026-10-24T08:00:00'),
      })

      const { entries } = await dailyLog()

      expect(entries.map((entry) => entry.loggedAt)).toEqual([
        '2026-10-24T14:53:00.000Z',
        '2026-10-24T14:43:00.000Z',
        '2026-10-24T12:00:00.000Z',
      ])
    })

    it('only returns the entries of the requested day in the requested time zone', async () => {
      for (const [name, localDateTime] of [
        ['Day before', '2026-10-23T23:59:59'],
        ['Start of day', '2026-10-24T00:00:00'],
        ['End of day', '2026-10-24T23:59:59'],
        ['Day after', '2026-10-25T00:00:00'],
      ] as const) {
        await seedFoodEntry(database, { ...tortillas, name, loggedAt: newYorkTime(localDateTime) })
      }

      const { entries } = await dailyLog()

      expect(entries.map((entry) => entry.name)).toEqual(['End of day', 'Start of day'])
    })

    it('uses the time zone to decide which day an entry belongs to', async () => {
      await seedFoodEntry(database, { ...tortillas, loggedAt: newYorkTime('2026-10-24T22:00:00') })

      const newYork = await dailyLog({ date: '2026-10-24', timeZone: 'America/New_York' })
      const tokyo = await dailyLog({ date: '2026-10-25', timeZone: 'Asia/Tokyo' })
      const tokyoDayBefore = await dailyLog({ date: '2026-10-24', timeZone: 'Asia/Tokyo' })

      expect(newYork.entries).toHaveLength(1)
      expect(tokyo.entries).toHaveLength(1)
      expect(tokyoDayBefore.entries).toEqual([])
    })

    it.each([
      ['America/Santiago', '2026-09-05', '2026-09-06', '2026-09-06T04:00:00.000Z'],
      ['America/Havana', '2026-03-07', '2026-03-08', '2026-03-08T05:00:00.000Z'],
      ['Atlantic/Azores', '2026-03-28', '2026-03-29', '2026-03-29T01:00:00.000Z'],
    ])(
      'ends the day at midnight in %s when the clocks skip it',
      async (timeZone, day, next, midnight) => {
        const instant = new Date(midnight)
        const before = new Date(instant.getTime() - 1)
        await seedFoodEntry(database, { ...tortillas, name: 'Before', loggedAt: before })
        await seedFoodEntry(database, { ...tortillas, name: 'After', loggedAt: instant })

        const names = async (date: string) =>
          (await dailyLog({ date, timeZone })).entries.map(({ name }) => name)

        expect(await names(day)).toEqual(['Before'])
        expect(await names(next)).toEqual(['After'])
      },
    )

    it('accepts the legacy name of a time zone', async () => {
      await seedFoodEntry(database, {
        ...tortillas,
        loggedAt: new Date('2026-10-25T06:59:59.999Z'),
      })

      expect((await dailyLog({ date: '2026-10-24', timeZone: 'PST' })).entries).toHaveLength(1)
    })

    it("does not return other users' entries", async () => {
      await seedFoodEntry(database, { ...tortillas, username: OTHER_USERNAME, name: 'Pizza' })
      await seedWaterEntry(database, {
        username: OTHER_USERNAME,
        loggedAt: newYorkTime('2026-10-24T12:00:00'),
        amount: 8,
      })

      const log = await dailyLog()

      expect(log.entries).toEqual([])
      expect(log.totals.calories).toBe(0)
      expect(log.totals.water).toBe(0)
    })
  })

  describe('totals', () => {
    it('adds up the calories and nutrients of the day', async () => {
      await seedFoodEntry(database, tortillas)
      await seedFoodEntry(database, {
        username: USERNAME,
        loggedAt: newYorkTime('2026-10-24T10:54:00'),
        name: '2 huevos + medio tomate + 2 cdas frijoles',
        servingSize: '1 serving',
        quantity: 1,
        calories: 181,
        protein: 14,
        carbohydrate: 8.3,
        fat: 11.4,
        fiber: 0,
        sugar: 2.6,
        sodium: 380,
      })

      const { totals } = await dailyLog()

      expect(totals.calories).toBeCloseTo(281)
      expect(totals.protein).toBeCloseTo(16.5)
      expect(totals.carbohydrate).toBeCloseTo(29.3)
      expect(totals.fat).toBeCloseTo(12.6)
      expect(totals.fiber).toBeCloseTo(3)
      expect(totals.sugar).toBeCloseTo(3)
      expect(totals.sodium).toBeCloseTo(400)
    })

    it('adds up the entry totals it shows, each rounded to two decimals', async () => {
      const halfServing = { ...tortillas, quantity: 0.5, calories: 12.01, protein: 12.01 }
      await seedFoodEntry(database, halfServing)
      await seedFoodEntry(database, { ...halfServing, name: 'Otra' })

      const { entries, totals } = await dailyLog()

      expect(entries).toEqual([
        expect.objectContaining({ calories: 6.01, protein: 6.01 }),
        expect.objectContaining({ calories: 6.01, protein: 6.01 }),
      ])
      expect(totals).toEqual(expect.objectContaining({ calories: 12.02, protein: 12.02 }))
    })

    it('counts a missing nutrient as 0', async () => {
      await seedFoodEntry(database, { ...tortillas, sugar: 10 })
      await seedFoodEntry(database, {
        username: USERNAME,
        loggedAt: newYorkTime('2026-10-24T12:00:00'),
        name: 'Sin datos de azúcar',
        servingSize: '1 serving',
        quantity: 1,
        calories: 50,
      })

      const { totals } = await dailyLog()

      expect(totals.sugar).toBeCloseTo(10)
      expect(totals.calories).toBeCloseTo(150)
    })

    it('counts only food entries, not water, as food entries', async () => {
      await seedFoodEntry(database, tortillas)
      await seedFoodEntry(database, { ...tortillas, name: 'Otra' })
      await seedWaterEntry(database, {
        username: USERNAME,
        loggedAt: newYorkTime('2026-10-24T10:43:00'),
        amount: 16.9,
      })

      expect((await dailyLog()).totals.foodEntries).toBe(2)
    })

    it('adds up the water of the day', async () => {
      for (const amount of [10, 6.9]) {
        await seedWaterEntry(database, {
          username: USERNAME,
          loggedAt: newYorkTime('2026-10-24T10:43:00'),
          amount,
        })
      }

      const { totals } = await dailyLog()

      expect(totals.water).toBeCloseTo(16.9)
      expect(totals.calories).toBe(0)
    })
  })
})
