import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createClient } from '@libsql/client'
import { type LibSQLDatabase, drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import * as schema from './schema'

const DEFAULT_DATABASE_URL = 'file:data/sqlite.db'

const databaseUrl = (): string => {
  const url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL
  if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true })
  return url
}

const open = async (): Promise<LibSQLDatabase<typeof schema>> => {
  const database = drizzle(createClient({ url: databaseUrl() }), { schema })
  await migrate(database, { migrationsFolder: join(process.cwd(), 'drizzle') })
  return database
}

let opening: Promise<LibSQLDatabase<typeof schema>> | undefined

export const database = (): Promise<LibSQLDatabase<typeof schema>> => {
  opening ??= open()
  return opening
}
