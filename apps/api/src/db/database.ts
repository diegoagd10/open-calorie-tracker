import type { OnApplicationShutdown } from '@nestjs/common'
import { type Client, createClient } from '@libsql/client'
import { sql } from 'drizzle-orm'
import { type LibSQLDatabase, drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { fileURLToPath } from 'node:url'
import { webSchema } from '../auth/web/better-auth/schema.js'
import { assertConverted, assertManualSchema } from './web-cutover.js'
import { backfillServingSizeKeys } from './backfill-serving-size-keys.js'
import * as schema from './schema.js'

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url))

// oxlint-disable-next-line local/no-comments
// How long a write waits for another connection's lock, e.g. a seed script's, before failing with
// SQLITE_BUSY. Without it, it fails immediately.
const BUSY_TIMEOUT_MS = 5_000

const runtimeSchema = { ...schema, users: webSchema.user }
type Store = LibSQLDatabase<typeof runtimeSchema>
type Identity = { kind: 'manual' } | { kind: 'better-auth'; cutoff: number; secret: string }

const openSchema = async (db: Store) => {
  const shape = await db.get<{
    marker: number
    legacy: number
    users: number
    expanded: number
  }>(sql`
    SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE name='oct_cutover') AS marker,
      EXISTS(SELECT 1 FROM sqlite_schema WHERE name='users') AS users,
      EXISTS(SELECT 1 FROM pragma_table_info('users') WHERE name='password_hash') AS legacy,
      EXISTS(SELECT 1 FROM sqlite_schema WHERE name IN ('ba_account','ba_session','ba_verification'))
        OR EXISTS(SELECT 1 FROM pragma_table_info('users') WHERE name='email_verified') AS expanded
  `)
  if (!shape) throw new Error('Cannot inspect the web schema')
  if (shape.marker || (shape.users && !shape.legacy)) return assertConverted(db)
  if (!shape.expanded) await migrate(db, { migrationsFolder })
  await assertManualSchema(db)
  return undefined
}

export class Database implements OnApplicationShutdown {
  private constructor(
    private readonly client: Client,
    readonly db: Store,
    readonly identity: Identity,
  ) {}

  static async connect(url: string, webSecret = process.env['OCT_WEB_SECRET']): Promise<Database> {
    const client = createClient({ url, timeout: BUSY_TIMEOUT_MS })
    const db = drizzle(client, { schema: runtimeSchema })
    try {
      const cutoff = await openSchema(db).catch(() => {
        throw new Error('The database is not ready for web authentication')
      })
      let identity: Identity = { kind: 'manual' }
      if (cutoff !== undefined) {
        if (!webSecret || webSecret.length < 32)
          throw new Error('OCT_WEB_SECRET is required for web authentication')
        identity = { kind: 'better-auth', cutoff, secret: webSecret }
      }
      await backfillServingSizeKeys(db)
      return new Database(client, db, identity)
    } catch (error) {
      client.close()
      throw error
    }
  }

  close() {
    this.client.close()
  }

  onApplicationShutdown() {
    this.close()
  }
}
