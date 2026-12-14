import type { OnApplicationShutdown } from '@nestjs/common'
import { type Client, createClient } from '@libsql/client'
import { sql } from 'drizzle-orm'
import { type LibSQLDatabase, drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { assertConverted, migrationsFolder } from './web-cutover.js'
import { backfillServingSizeKeys } from './backfill-serving-size-keys.js'
import * as schema from './schema.js'

// oxlint-disable-next-line local/no-comments
// How long a write waits for another connection's lock, e.g. a seed script's, before failing with
// SQLITE_BUSY. Without it, it fails immediately.
const BUSY_TIMEOUT_MS = 5_000

type Store = LibSQLDatabase<typeof schema>
type Identity = { kind: 'manual' } | { kind: 'better-auth'; cutoff: number; secret: string }

const openSchema = async (db: Store) => {
  const existing = await db.get<{ populated: number }>(
    sql`SELECT EXISTS(SELECT 1 FROM sqlite_schema) AS populated`,
  )
  if (existing?.populated !== 0) await assertConverted(db)
  await migrate(db, { migrationsFolder })
  return assertConverted(db)
}

export class Database implements OnApplicationShutdown {
  private constructor(
    private readonly client: Client,
    readonly db: Store,
    readonly identity: Identity,
  ) {}

  static async connect(url: string, webSecret = process.env['OCT_WEB_SECRET']): Promise<Database> {
    if (!webSecret || webSecret.length < 32)
      throw new Error('OCT_WEB_SECRET is required for web authentication')
    const client = createClient({ url, timeout: BUSY_TIMEOUT_MS })
    const db = drizzle(client, { schema })
    try {
      const cutoff = await openSchema(db).catch(() => {
        throw new Error('The database is not ready for web authentication')
      })
      await backfillServingSizeKeys(db)
      return new Database(client, db, { kind: 'better-auth', cutoff, secret: webSecret })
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
