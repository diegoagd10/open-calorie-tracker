import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { expect, it } from 'vite-plus/test'
import { Database } from '../../../db/database.js'

it('installs the private connection tables without granting access or creating accounts', async () => {
  const database = await Database.connect(':memory:', randomBytes(32).toString('hex'))
  try {
    const db = database.db
    const tables = await db.all<{ name: string }>(sql`
      SELECT name FROM sqlite_schema WHERE type='table' AND name IN
        ('oauth_intents','oauth_pending','oauth_connections','oauth_client_versions') ORDER BY name
    `)
    expect(tables.map((row) => row.name)).toEqual([
      'oauth_client_versions',
      'oauth_connections',
      'oauth_intents',
      'oauth_pending',
    ])
    const key = await db.all<{ name: string }>(sql`
      SELECT name FROM pragma_table_info('oauth_connections') WHERE pk>0 ORDER BY pk
    `)
    expect(key.map((row) => row.name)).toEqual(['owner_id', 'client_id'])
    const fks = await db.all<{ owner: string }>(sql`
      SELECT "table" AS owner FROM pragma_foreign_key_list('oauth_connections') WHERE "from"='owner_id'
    `)
    expect(fks).toEqual([{ owner: 'users' }])
    expect(
      await db.get(sql`SELECT
      (SELECT count(*) FROM oauth_connections) AS grants,
      (SELECT count(*) FROM oauth_pending) AS approvals,
      (SELECT count(*) FROM oauth_intents) AS requests,
      (SELECT count(*) FROM users) AS owners`),
    ).toEqual({ grants: 0, approvals: 0, requests: 0, owners: 0 })
    expect(await db.all(sql`PRAGMA foreign_key_check`)).toEqual([])
  } finally {
    database.close()
  }
})
