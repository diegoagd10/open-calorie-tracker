import { getTableName } from 'drizzle-orm'
import { getTableConfig } from 'drizzle-orm/sqlite-core'
import * as schema from './schema.js'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { describe, expect, it, onTestFinished } from 'vite-plus/test'
import { bridgeDatabase } from '../../test/bridge-database.js'
import { Database } from './database.js'

const secret = randomBytes(32).toString('hex')
const fixture = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-startup-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'isolated.sqlite')
  return { path, url: `file:${path}` }
}

describe('web database startup', () => {
  it('requires an independent web secret before creating a file', async () => {
    const { url, path } = await fixture()
    await expect(Database.connect(url, '').then((database) => database.close())).rejects.toThrow(
      'OCT_WEB_SECRET',
    )
    expect(existsSync(path)).toBe(false)
  })

  it('initializes an empty installation once, with no legacy password column', async () => {
    const { url } = await fixture()
    const first = await Database.connect(url, secret)
    const initial = first.identity
    try {
      expect(initial.kind).toBe('better-auth')
      expect(
        await first.db.all(
          sql`SELECT name FROM pragma_table_info('users') WHERE name='password_hash'`,
        ),
      ).toEqual([])
    } finally {
      first.close()
    }
    const second = await Database.connect(url, secret)
    try {
      expect(
        second.identity.kind === 'better-auth' &&
          initial.kind === 'better-auth' &&
          second.identity.cutoff === initial.cutoff,
      ).toBe(true)
      expect(await second.db.all(sql`SELECT id FROM oct_cutover`)).toEqual([{ id: 1 }])
      expect(
        await second.db.all(
          sql`SELECT count(*) AS n FROM __drizzle_migrations WHERE created_at=1797265073713`,
        ),
      ).toEqual([{ n: 1 }])
    } finally {
      second.close()
    }
  })

  it('preserves the declared ownership constraints in the migrated schema', async () => {
    const { url } = await fixture()
    const database = await Database.connect(url, secret)
    try {
      for (const table of [
        schema.apiKeys,
        schema.dailyGoals,
        schema.deletedRequests,
        schema.foodEntries,
        schema.servingSizeKeys,
        schema.servingSizes,
        schema.waterEntries,
        schema.webAccounts,
        schema.webSessions,
        schema.weightEntries,
        schema.weightGoals,
      ]) {
        const owner = getTableConfig(table).foreignKeys.find(
          (key) => key.reference().foreignTable === schema.users,
        )
        const column = owner?.reference().columns[0]?.name
        expect(column).toBe('user_id')
        expect(owner?.onDelete).toBe('cascade')
        expect(
          await database.db.all(
            sql`SELECT "from","to",on_delete FROM pragma_foreign_key_list(${getTableName(table)}) WHERE "table"='users'`,
          ),
        ).toEqual([{ from: column, to: 'id', on_delete: 'CASCADE' }])
      }
    } finally {
      database.close()
    }
  })

  it('blocks ordinary startup on a pre-cutover database without altering it', async () => {
    const { url, path } = await fixture()
    const manual = await bridgeDatabase(url)
    manual.close()
    const before = await readFile(path)
    await expect(
      Database.connect(url, secret).then((database) => database.close()),
    ).rejects.toThrow('not ready')
    expect((await readFile(path)).equals(before)).toBe(true)
  })
})
