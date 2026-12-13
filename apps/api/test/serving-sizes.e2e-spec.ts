import { MAX_SERVING_SIZE_LENGTH } from '@open-calorie-tracker/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { backfillServingSizeKeys } from '../src/db/backfill-serving-size-keys.js'
import { Database } from '../src/db/database.js'
import { servingSizes } from '../src/db/schema.js'
import { seedUser } from '../src/db/seed.js'
import {
  INVALID_TOKENS,
  type TestApp,
  accessTokenFor,
  createTestApp,
  userIdOf,
  withBearer,
} from './app.js'

const USERNAME = 'diego'
const OTHER_USERNAME = 'ana'
const PASSWORD = 'correct-horse-battery-staple'

type ServingSize = { id: number; name: string }

describe('serving sizes (e2e)', () => {
  let app: TestApp
  let token: string

  beforeEach(async () => {
    app = await createTestApp()
    const database = app.get(Database)
    await seedUser(database, { username: USERNAME, password: PASSWORD })
    await seedUser(database, { username: OTHER_USERNAME, password: PASSWORD })
    token = await accessTokenFor(app, USERNAME, PASSWORD)
  })

  afterEach(async () => {
    await app.close()
  })

  type Bearer = string | null | undefined

  const withToken = (pending: request.Test, bearer: Bearer) =>
    withBearer(pending, bearer === undefined ? token : bearer)

  const create = (body: object, bearer?: Bearer) =>
    withToken(request(app.getHttpServer()).post('/v1/serving-sizes').send(body), bearer)

  const list = (bearer?: Bearer) =>
    withToken(request(app.getHttpServer()).get('/v1/serving-sizes'), bearer)

  const tokenOf = (username: string) => accessTokenFor(app, username, PASSWORD)

  const servingSizesOf = async (bearer?: Bearer) => {
    const response = await list(bearer)
    expect(response.status).toBe(200)
    return response.body as ServingSize[]
  }

  const created = async (name: string, bearer?: Bearer) => {
    const response = await create({ name }, bearer)
    expect(response.status).toBe(201)
    return response.body as ServingSize
  }

  describe('POST /v1/serving-sizes', () => {
    it('adds a new serving size to the list with 201, trimmed and with single spaces', async () => {
      const response = await create({ name: '  1   bowl ' })

      expect(response.status).toBe(201)
      expect(response.body).toEqual({ id: expect.any(Number) as unknown, name: '1 bowl' })
      expect(await servingSizesOf()).toEqual([response.body])
    })

    it('returns the existing one with 200 regardless of case', async () => {
      const existing = await created('1 cup (245 g)')

      const response = await create({ name: '1 CUP (245 G)' })

      expect(response.status).toBe(200)
      expect(response.body).toEqual(existing)
      expect(await servingSizesOf()).toEqual([existing])
    })

    it('reuses the first accented spelling, preserving the distinction from an unaccented one', async () => {
      const first = await created('1 tazón')
      const plain = await created('1 tazon')
      const other = await tokenOf(OTHER_USERNAME)
      const theirs = await created('1 TAZÓN', other)

      for (const name of ['1 TAZÓN', '  1   TAZO\u0301N ']) {
        const response = await create({ name })
        expect(response.status).toBe(200)
        expect(response.body).toEqual(first)
      }
      expect(await servingSizesOf()).toEqual([plain, first])
      expect(await servingSizesOf(other)).toEqual([theirs])
    })

    it('stores a single serving size for concurrent equivalent requests', async () => {
      const responses = await Promise.all(
        ['tazón', 'TAZÓN', 'Tazo\u0301n'].map((name) => create({ name })),
      )

      expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([200, 200, 201])
      const [saved] = await servingSizesOf()
      for (const response of responses) expect(response.body).toEqual(saved)
      expect(await app.get(Database).db.select().from(servingSizes)).toHaveLength(1)
    })

    it('lists the oldest equivalent serving size and keeps earlier food references valid', async () => {
      const database = app.get(Database)
      const userId = await userIdOf(database, USERNAME)
      const insert = (name: string) =>
        database.db.insert(servingSizes).values({ userId, name }).returning().get()
      const first = await insert('tazón')
      const old = await insert('TAZÓN')
      const food = await withToken(
        request(app.getHttpServer()).post('/v1/food-entries').send({
          name: 'Avena',
          servingSizeId: old.id,
          quantity: 1,
          calories: 90,
        }),
        token,
      )
      expect(food.status).toBe(201)

      await backfillServingSizeKeys(database.db)
      await backfillServingSizeKeys(database.db)

      const expected = { id: first.id, name: first.name }
      expect(await servingSizesOf()).toEqual([expected])
      const response = await create({ name: old.name })
      expect(response.status).toBe(200)
      expect(response.body).toEqual(expected)
      const { id } = food.body as { id: number }
      const stored = await withToken(
        request(app.getHttpServer()).get(`/v1/food-entries/${id}`),
        token,
      )
      expect(stored.status).toBe(200)
      expect(stored.body).toMatchObject({ servingSizeId: old.id, servingSize: old.name })
    })

    it("keeps another user's serving size with the same text apart", async () => {
      const otherToken = await tokenOf(OTHER_USERNAME)
      const theirs = await created('1 burrito', otherToken)

      const mine = await created('1 burrito')

      expect(mine.id).not.toBe(theirs.id)
      expect(await servingSizesOf()).toEqual([mine])
      expect(await servingSizesOf(otherToken)).toEqual([theirs])
    })

    it(`accepts a name of ${MAX_SERVING_SIZE_LENGTH} characters`, async () => {
      const name = 'a'.repeat(MAX_SERVING_SIZE_LENGTH)

      expect((await created(name)).name).toBe(name)
    })
  })

  describe('GET /v1/serving-sizes', () => {
    it('returns an empty list to a user without serving sizes', async () => {
      expect(await servingSizesOf()).toEqual([])
    })

    it("returns only the user's own, alphabetically regardless of case", async () => {
      await created('1 burrito', await tokenOf(OTHER_USERNAME))
      for (const name of ['1 slice', 'Bowl', '1 cup', 'apple']) await created(name)

      const names = (await servingSizesOf()).map((servingSize) => servingSize.name)

      expect(names).toEqual(['1 cup', '1 slice', 'apple', 'Bowl'])
    })
  })

  describe('validation', () => {
    it.each([
      ['an empty name', { name: '' }],
      ['a blank name', { name: '   ' }],
      ['a name that is too long', { name: 'a'.repeat(MAX_SERVING_SIZE_LENGTH + 1) }],
      ['a missing name', {}],
      ['an unknown key', { name: '1 cup', userId: 2 }],
    ])('rejects %s with 400 and adds nothing', async (_case, body) => {
      const response = await create(body)

      expect(response.status).toBe(400)
      expect(await servingSizesOf()).toEqual([])
    })
  })

  describe('authentication', () => {
    const requests = [
      ['POST', (bearer?: Bearer) => create({ name: '1 cup' }, bearer)],
      ['GET', (bearer?: Bearer) => list(bearer)],
    ] as const

    it.each(requests)('rejects %s without a token with 401', async (_method, send) => {
      expect((await send(null)).status).toBe(401)
    })

    it.each(
      requests.flatMap(([method, send]) =>
        INVALID_TOKENS.map(([tokenCase, invalid]) => [method, tokenCase, send, invalid] as const),
      ),
    )('rejects %s with %s with 401', async (_method, _tokenCase, send, invalid) => {
      expect((await send(await invalid())).status).toBe(401)
    })
  })
})
