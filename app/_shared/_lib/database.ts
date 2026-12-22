import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createClient } from '@libsql/client'
import { type LibSQLDatabase, drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { lazy } from './lazy'
import * as schema from './schema'

const DEFAULT_DATABASE_URL = 'file:data/sqlite.db'

export const database = lazy(async (): Promise<LibSQLDatabase<typeof schema>> => {
  const url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL
  if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true })
  const db = drizzle(createClient({ url }), { schema })
  await migrate(db, { migrationsFolder: join(process.cwd(), 'drizzle') })
  return db
})
