import { TEST_ENV } from '../../test/app.js'
import { sql } from 'drizzle-orm'
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from './database.js'
import { insertOnce, removeEntry } from './insert-once.js'
import { deletedRequests, users, waterEntries } from './schema.js'

const REQUEST_ID = '0b7f5a3e-6c1d-4f0a-9d53-2f1c8f0f3b11'
const NINE_AM = new Date('2026-01-01T14:00:00.000Z')

describe('insertOnce', () => {
  let database: Database
  let ana: number

  const newUser = async (username: string) => {
    const [user] = await database.db.insert(users).values({ username }).returning({ id: users.id })
    if (user === undefined) throw new Error(`${username} was not inserted`)
    return user.id
  }

  const logWater = (amount: number, requestId?: string, userId = ana) =>
    insertOnce(database.db, waterEntries, { userId, loggedAt: NINE_AM, amount, requestId })

  const storedAmounts = async () =>
    (await database.db.select().from(waterEntries)).map(({ userId, amount }) => ({
      userId,
      amount,
    }))

  beforeEach(async () => {
    database = await Database.connect(':memory:', TEST_ENV.OCT_WEB_SECRET)
    ana = await newUser('ana')
  })

  afterEach(() => {
    database.close()
  })

  it('inserts the row and returns it', async () => {
    const row = await logWater(8, REQUEST_ID)

    expect(row).toEqual({
      id: expect.any(Number) as unknown,
      userId: ana,
      loggedAt: NINE_AM,
      amount: 8,
      requestId: REQUEST_ID,
    })
    expect(await storedAmounts()).toEqual([{ userId: ana, amount: 8 }])
  })

  it('gives a retry the row of the first request, and drops its values', async () => {
    const first = await logWater(8, REQUEST_ID)

    const retry = await logWater(16, REQUEST_ID)

    expect(retry).toEqual(first)
    expect(await storedAmounts()).toEqual([{ userId: ana, amount: 8 }])
  })

  it('leaves one row when two requests with the same id arrive at the same time', async () => {
    const [first, second] = await Promise.all([logWater(8, REQUEST_ID), logWater(16, REQUEST_ID)])

    expect(second).toEqual(first)
    expect(await storedAmounts()).toHaveLength(1)
  })

  it('inserts a row for each user that sends the same request id', async () => {
    const ben = await newUser('ben')

    await logWater(8, REQUEST_ID)
    await logWater(16, REQUEST_ID, ben)

    expect(await storedAmounts()).toEqual([
      { userId: ana, amount: 8 },
      { userId: ben, amount: 16 },
    ])
  })

  it('inserts a row on every call without a request id', async () => {
    await logWater(8)
    await logWater(8)

    expect(await storedAmounts()).toHaveLength(2)
  })

  it('protects the key for 30 days from deletion and purges expired keys on removal', async () => {
    const clock = () =>
      database.db.get<{ ms: number }>(sql`select round(unixepoch('subsec') * 1000) as ms`)
    const retention = 30 * 24 * 60 * 60 * 1000
    const entry = await logWater(8, REQUEST_ID)
    const before = await clock()
    await removeEntry(database.db, 'water', ana, entry.id)
    const after = await clock()
    const keys = await database.db.select().from(deletedRequests)
    expect(keys).toEqual([
      { userId: ana, type: 'water', requestId: REQUEST_ID, expiresAt: expect.any(Date) as unknown },
    ])
    const expiresAt = keys[0]?.expiresAt.getTime()
    expect(expiresAt).toBeGreaterThanOrEqual(before.ms + retention)
    expect(expiresAt).toBeLessThanOrEqual(after.ms + retention)

    await database.db.update(deletedRequests).set({ expiresAt: new Date(before.ms) })
    const fresh = await logWater(16, REQUEST_ID)
    expect(fresh.amount).toBe(16)
    const unkeyed = await logWater(8)
    await removeEntry(database.db, 'water', ana, unkeyed.id)
    expect(await database.db.select().from(deletedRequests)).toEqual([])
    expect(await logWater(8, REQUEST_ID)).toEqual(fresh)
  })

  it('rolls back the key if the delete fails', async () => {
    const entry = await logWater(8, REQUEST_ID)
    await database.db.run(sql`
      CREATE TRIGGER fail_delete BEFORE DELETE ON water_entries
      BEGIN SELECT RAISE(ABORT, 'Delete failed'); END
    `)

    await expect(removeEntry(database.db, 'water', ana, entry.id)).rejects.toThrow('Delete failed')

    expect(await database.db.select().from(deletedRequests)).toEqual([])
    expect(await storedAmounts()).toEqual([{ userId: ana, amount: 8 }])
  })

  it('fails on a table without the unique index of oncePerRequest', async () => {
    const unindexed = sqliteTable('unindexed_entries', {
      id: integer('id').primaryKey({ autoIncrement: true }),
      userId: integer('user_id').notNull(),
      amount: real('amount').notNull(),
      requestId: text('request_id'),
    })
    await database.db.run(
      sql`CREATE TABLE unindexed_entries (id integer PRIMARY KEY AUTOINCREMENT, user_id integer NOT NULL, amount real NOT NULL, request_id text)`,
    )

    await expect(
      insertOnce(database.db, unindexed, { userId: ana, amount: 8, requestId: REQUEST_ID }),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('ON CONFLICT clause does not match') as unknown },
    })
  })
})
