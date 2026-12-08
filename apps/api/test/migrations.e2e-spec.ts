import { createClient } from '@libsql/client'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { foodEntries } from '../src/db/schema.js'

const MIGRATE_TIMEOUT_MS = 30_000

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))

type Journal = { entries: { tag: string }[] }

describe('migrations (e2e)', () => {
  let dataDir: string
  let url: string

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'open-calorie-tracker-migrations-test-'))
    url = `file:${join(dataDir, 'sqlite.db')}`
  })

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true })
  })

  const migrateUpTo = async (lastTag: string) => {
    const folder = join(dataDir, 'drizzle')
    await cp(migrationsFolder, folder, { recursive: true })
    const journalPath = join(folder, 'meta', '_journal.json')
    const journal = JSON.parse(await readFile(journalPath, 'utf8')) as Journal
    const last = journal.entries.findIndex((entry) => entry.tag === lastTag)
    journal.entries = journal.entries.slice(0, last + 1)
    await writeFile(journalPath, JSON.stringify(journal))
    const client = createClient({ url })
    await migrate(drizzle(client), { migrationsFolder: folder })
    return client
  }

  it(
    '0008 turns the entry totals of existing food entries into per-serving values',
    async () => {
      const client = await migrateUpTo('0007_drop_entry_attempt')
      await client.execute("INSERT INTO users (username, password_hash) VALUES ('diego', 'x')")
      await client.execute("INSERT INTO serving_sizes (user_id, name) VALUES (1, '1 cup')")
      await client.execute(
        `INSERT INTO food_entries
        (user_id, logged_at, name, source_id, serving_size_id, quantity, calories, protein, fat)
      VALUES
        (1, 0, 'Granola', 1, 1, 3, 100, 0.5, NULL),
        (1, 0, 'Yogurt', 1, 1, 0.5, 6.01, 6, 1)`,
      )
      client.close()

      const database = await Database.connect(url)
      const stored = await database.db.select().from(foodEntries)
      database.close()

      expect(stored).toEqual([
        expect.objectContaining({ quantity: 3, calories: 100 / 3, protein: 0.5 / 3, fat: null }),
        expect.objectContaining({ quantity: 0.5, calories: 12.02, protein: 12, fat: 2 }),
      ])
    },
    MIGRATE_TIMEOUT_MS,
  )
})
