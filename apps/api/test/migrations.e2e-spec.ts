import { createClient } from '@libsql/client'
import { totalOf } from '@open-calorie-tracker/shared'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { foodEntries, servingSizes, users } from '../src/db/schema.js'
import * as schema from '../src/db/schema.js'
import { sourceIdOf } from '../src/food-entries/food-entries.service.js'

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))

type Journal = { entries: { idx: number; tag: string }[] }

const migrationsUpTo = async (dir: string, tag: string) => {
  await cp(migrationsFolder, dir, { recursive: true })
  const journalPath = join(dir, 'meta/_journal.json')
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as Journal
  const last = journal.entries.findIndex((entry) => entry.tag === tag)
  await writeFile(
    journalPath,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, last + 1) }),
  )
}

const storedTotals = [
  { name: 'Yogurt', quantity: 3, calories: 99.99, protein: 36.06 },
  { name: 'Granola', quantity: 1.5, calories: 18.02, protein: 0.5 },
  { name: 'Rice', quantity: 2.62, calories: 393, protein: null },
  { name: 'Half', quantity: 0.5, calories: 6.01, protein: 6.01 },
  { name: 'Tiny', quantity: 0.01, calories: 0.12, protein: 0 },
]

describe('migration 0008_store_per_serving_values (e2e)', () => {
  let dir: string
  let url: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'oct-migrations-'))
    url = `file:${join(dir, 'db.sqlite')}`
    const before = join(dir, 'drizzle')
    await migrationsUpTo(before, '0007_drop_entry_attempt')
    const client = createClient({ url })
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: before })
    const user = await db
      .insert(users)
      .values({ username: 'ana', passwordHash: 'hash' })
      .returning()
      .get()
    const servingSize = await db
      .insert(servingSizes)
      .values({ userId: user.id, name: '1 cup' })
      .returning()
      .get()
    await db.insert(foodEntries).values(
      storedTotals.map((entry) => ({
        ...entry,
        userId: user.id,
        servingSizeId: servingSize.id,
        sourceId: sourceIdOf('manual'),
        loggedAt: new Date('2026-12-01T12:00:00Z'),
      })),
    )
    client.close()
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('turns each stored Entry total into the Per-serving value that gives it back', async () => {
    const database = await Database.connect(url)
    const rows = await database.db
      .select({
        name: foodEntries.name,
        quantity: foodEntries.quantity,
        calories: foodEntries.calories,
        protein: foodEntries.protein,
      })
      .from(foodEntries)
      .orderBy(foodEntries.id)
    database.close()

    expect(rows).toEqual([
      { name: 'Yogurt', quantity: 3, calories: 33.33, protein: 12.02 },
      { name: 'Granola', quantity: 1.5, calories: 12.01, protein: 0.33 },
      { name: 'Rice', quantity: 2.62, calories: 150, protein: null },
      { name: 'Half', quantity: 0.5, calories: 12.02, protein: 12.02 },
      { name: 'Tiny', quantity: 0.01, calories: 12, protein: 0 },
    ])
    expect(rows.map(({ calories, quantity }) => totalOf(calories, quantity))).toEqual(
      storedTotals.map(({ calories }) => calories),
    )
  })
})
