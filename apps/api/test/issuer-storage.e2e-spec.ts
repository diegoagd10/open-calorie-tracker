import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { Database } from '../src/db/database.js'

let store: Database

beforeEach(async () => {
  store = await Database.connect(':memory:', randomBytes(32).toString('hex'))
})

afterEach(() => store.close())

describe('isolated issuer storage', () => {
  it('installs all eleven tables without creating web or technical users', async () => {
    const tables = await store.db.all<{ name: string }>(sql`SELECT name FROM sqlite_schema
      WHERE type = 'table' AND name GLOB 'issuer_*' ORDER BY name`)
    expect(tables.map((row) => row.name)).toEqual([
      'issuer_account',
      'issuer_oauth_access_token',
      'issuer_oauth_client',
      'issuer_oauth_client_assertion',
      'issuer_oauth_client_resource',
      'issuer_oauth_consent',
      'issuer_oauth_refresh_token',
      'issuer_oauth_resource',
      'issuer_session',
      'issuer_user',
      'issuer_verification',
    ])
    expect(
      await store.db.all(sql`SELECT id FROM users UNION ALL SELECT id FROM issuer_user`),
    ).toEqual([])
  })

  it('permits a client on two resources but rejects a repeated binding', async () => {
    const db = store.db
    await db.run(
      sql`INSERT INTO issuer_oauth_client (id, clientId, redirectUris) VALUES ('c', 'client', '[]')`,
    )
    await db.run(
      sql`INSERT INTO issuer_oauth_resource (id, identifier, name) VALUES ('a','a','First'),('b','b','Second')`,
    )
    const bind = (id: string, resource: string) =>
      db.run(
        sql`INSERT INTO issuer_oauth_client_resource (id, clientId, resourceId) VALUES (${id},'client',${resource})`,
      )
    await bind('one', 'a')
    await bind('two', 'b')
    await expect(bind('three', 'a')).rejects.toThrow()
    await db.run(sql`DELETE FROM issuer_oauth_resource WHERE id='b'`)
    expect(await db.all(sql`SELECT id FROM issuer_oauth_client_resource`)).toEqual([{ id: 'one' }])
    await db.run(sql`DELETE FROM issuer_oauth_client WHERE id='c'`)
    expect(await db.all(sql`SELECT id FROM issuer_oauth_client_resource`)).toEqual([])
  })

  it('enforces a unique assertion id even when expiry differs', async () => {
    const remember = (expires: number) =>
      store.db.run(
        sql`INSERT INTO issuer_oauth_client_assertion (id,expiresAt) VALUES ('same',${expires})`,
      )
    await remember(1000)
    await expect(remember(2000)).rejects.toThrow()
    expect(await store.db.all(sql`SELECT expiresAt FROM issuer_oauth_client_assertion`)).toEqual([
      { expiresAt: 1000 },
    ])
  })
})
