import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import * as schema from './schema'

const DEFAULT_DATABASE_URL = 'file:data/sqlite.db'

const databaseUrl = () => {
  const url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL
  if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true })
  return url
}

const open = async () => {
  const database = drizzle(createClient({ url: databaseUrl() }), { schema })
  await migrate(database, { migrationsFolder: join(process.cwd(), 'drizzle') })
  return database
}

export type Database = Awaited<ReturnType<typeof open>>

let opening: Promise<Database> | undefined

export const database = () => {
  opening ??= open()
  return opening
}
