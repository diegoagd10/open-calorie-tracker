import { type Client, createClient } from '@libsql/client'
import { totalOf } from '@open-calorie-tracker/shared'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { foodEntries, servingSizes } from '../src/db/schema.js'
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

const insertManualUser = async (client: Client, username: string) => {
  const inserted = await client.execute({
    sql: 'INSERT INTO users(username, password_hash) VALUES (?, ?)',
    args: [username, 'hash'],
  })
  return Number(inserted.lastInsertRowid)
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
    const userId = await insertManualUser(client, 'ana')
    const servingSize = await db
      .insert(servingSizes)
      .values({ userId, name: '1 cup' })
      .returning()
      .get()
    await db.insert(foodEntries).values(
      storedTotals.map((entry) => ({
        ...entry,
        userId,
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

describe('migration 0010_expand_web_storage (e2e)', () => {
  let dir: string
  let url: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'oct-web-storage-'))
    url = `file:${join(dir, 'db.sqlite')}`
    const before = join(dir, 'drizzle')
    await migrationsUpTo(before, '0009_protect_deletes_and_normalize_serving_sizes')
    const client = createClient({ url })
    try {
      await migrate(drizzle(client), { migrationsFolder: before })
    } finally {
      client.close()
    }
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it.each(['empty', 'populated'])(
    'keeps the manual writer on a previously %s database',
    async (state) => {
      const populated = state === 'populated'
      const client = createClient({ url })
      try {
        if (populated) await insertManualUser(client, 'ana')
        const before = await client.execute('SELECT id, username, password_hash FROM users')
        const database = await Database.connect(url)
        database.close()

        const columns = (await client.execute('PRAGMA table_info(users)')).rows
        expect(columns.find((c) => c['name'] === 'password_hash')?.['notnull']).toBe(1)
        expect(columns.map((c) => c['name'])).toContain('email_verified')
        const after = await client.execute('SELECT id, username, password_hash FROM users')
        expect(after.rows).toEqual(before.rows)

        await insertManualUser(client, 'bob')
        const reopened = await Database.connect(url)
        reopened.close()
        const profiles = await client.execute(
          'SELECT username, email, email_verified FROM users ORDER BY id',
        )
        expect(profiles.rows.map((row) => row['username'])).toEqual(
          populated ? ['ana', 'bob'] : ['bob'],
        )
        for (const row of profiles.rows) {
          expect(row['email']).toBeNull()
          expect(row['email_verified']).toBe(0)
        }
        for (const table of ['ba_account', 'ba_session', 'ba_verification']) {
          expect((await client.execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0]?.['n']).toBe(
            0,
          )
        }
        expect((await client.execute('PRAGMA foreign_key_check')).rows).toEqual([])
        expect((await client.execute('PRAGMA integrity_check')).rows[0]?.['integrity_check']).toBe(
          'ok',
        )
      } finally {
        client.close()
      }
    },
  )

  it('ties each credential and session to a real owner and enforces unique identifiers', async () => {
    const database = await Database.connect(url)
    database.close()
    const client = createClient({ url })
    try {
      const owner = await insertManualUser(client, 'ana')
      const other = await insertManualUser(client, 'bob')
      const createAccount = (id: number, accountId: string) =>
        client.execute({
          sql: "INSERT INTO ba_account(user_id,account_id,provider_id,created_at,updated_at) VALUES (?,?,'credential',1,1)",
          args: [id, accountId],
        })
      const createSession = (id: number) =>
        client.execute({
          sql: "INSERT INTO ba_session(user_id,token,expires_at,created_at,updated_at) VALUES (?,'fixture',2,1,1)",
          args: [id],
        })

      await expect(createAccount(999, '999')).rejects.toThrow(/FOREIGN KEY/)
      await expect(createSession(999)).rejects.toThrow(/FOREIGN KEY/)
      await createAccount(owner, String(owner))
      await expect(createAccount(other, String(owner))).rejects.toThrow(/UNIQUE/)
      await expect(createAccount(owner, String(other))).rejects.toThrow(/UNIQUE/)
      await createSession(owner)
      await expect(createSession(other)).rejects.toThrow(/UNIQUE/)
      await client.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [owner] })
      expect((await client.execute('SELECT id FROM ba_account')).rows).toEqual([])
      expect((await client.execute('SELECT id FROM ba_session')).rows).toEqual([])
    } finally {
      client.close()
    }
  })
})
