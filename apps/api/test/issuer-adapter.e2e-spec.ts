import { cimd } from '@better-auth/cimd'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { mcp } from '@better-auth/mcp'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sql } from 'drizzle-orm'
import { expect, it } from 'vite-plus/test'
import { issuerSchema } from '../src/auth/oauth/schema.js'
import { Database } from '../src/db/database.js'

const secret = () => randomBytes(32).toString('hex')
const plugins = () => [
  mcp({
    resource: 'https://oct.invalid/mcp',
    allowDynamicClientRegistration: true,
    validateInitialAccessToken: () => false,
    disableJwtPlugin: true,
    refreshTokenReuseInterval: 0,
    loginPage: '/connect',
    consentPage: '/connect',
    scopes: ['meals:read', 'meals:append', 'offline_access'],
    grantTypes: ['authorization_code', 'refresh_token'],
  }),
  cimd({
    metadataProfile: 'mcp-2026-07-28',
    isMetadataDocumentUrlAllowed: () => false,
    fetchClientMetadataResource: async () => {
      throw new Error('Unexpected metadata request')
    },
  }),
]

const prefixed = (model: string) =>
  'issuer_' + model.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase())

const describeTable = (db: DatabaseSync, table: string) => ({
  columns: db
    .prepare(`SELECT name, CASE upper(type) WHEN 'DATE' THEN 'INTEGER' ELSE upper(type) END AS storage,
  [notnull], pk, dflt_value FROM pragma_table_info(?) ORDER BY name`)
    .all(table),
  indexes: db
    .prepare(`SELECT i.[unique], i.partial, group_concat(p.name,',' ORDER BY p.seqno) AS columns
  FROM pragma_index_list(?) i, pragma_index_info(i.name) p
  GROUP BY i.name ORDER BY columns, i.[unique]`)
    .all(table),
  references: db
    .prepare(
      `SELECT [from], [table], [to], on_delete, on_update FROM pragma_foreign_key_list(?) ORDER BY [from]`,
    )
    .all(table)
    .map((row) => ({ ...row })),
})

it('matches each SDK column, index and foreign key under the issuer prefix', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'oct-issuer-'))
  const path = join(directory, 'app.sqlite')
  const reference = new DatabaseSync(':memory:')
  try {
    await (await getMigrations({ database: reference, plugins: plugins() })).runMigrations()
    const store = await Database.connect('file:' + path, secret())
    store.close()
    const migrated = new DatabaseSync(path, { readOnly: true })
    try {
      const tables = reference
        .prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all()
      expect(tables).toHaveLength(11)
      for (const { name } of tables) {
        const model = String(name)
        const expected = describeTable(reference, model)
        const target = prefixed(model)
        expect(describeTable(migrated, target), target).toEqual({
          ...expected,
          references: expected.references.map((row) => ({
            ...row,
            table: prefixed(String(row['table'])),
          })),
        })
      }
    } finally {
      migrated.close()
    }
  } finally {
    reference.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

it('opens and closes a technical session through the private adapter without touching web identities', async () => {
  const store = await Database.connect(':memory:', secret())
  try {
    const issuer = betterAuth({
      database: drizzleAdapter(store.db, {
        provider: 'sqlite',
        schema: issuerSchema,
        transaction: true,
      }),
      secret: secret(),
      baseURL: 'https://oct.invalid',
      logger: { disabled: true },
      plugins: plugins(),
    })
    const { internalAdapter: adapter } = await issuer.$context
    const subject = await adapter.createUser(
      {
        name: 'subject',
        email: 'technical@oct.invalid',
        emailVerified: false,
      },
      { method: 'admin' },
    )
    const session = await adapter.createSession(subject.id)
    expect((await adapter.findSession(session.token))?.user.id).toEqual(subject.id)
    expect(await store.db.all(sql`SELECT userId FROM issuer_session`)).toEqual([
      { userId: subject.id },
    ])
    expect(
      await store.db.all(sql`SELECT id FROM users UNION ALL SELECT id FROM ba_session`),
    ).toEqual([])
    await adapter.deleteSession(session.token)
    expect(await adapter.findSession(session.token)).toBeNull()
    await adapter.deleteUser(subject.id)
    expect(
      await store.db.all(sql`SELECT id FROM issuer_user UNION ALL SELECT id FROM issuer_session`),
    ).toEqual([])
    expect(await store.db.all(sql`PRAGMA foreign_key_check`)).toEqual([])
  } finally {
    store.close()
  }
})
