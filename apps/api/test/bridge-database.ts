import { hash } from '@node-rs/argon2'
import { createClient } from '@libsql/client'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { backfillServingSizeKeys } from '../src/db/backfill-serving-size-keys.js'
import * as schema from '../src/db/schema.js'

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))
type Journal = { entries: { idx: number; tag: string }[] }

export const migrationsUpTo = async (dir: string, tag: string) => {
  await cp(migrationsFolder, dir, { recursive: true })
  const journalPath = join(dir, 'meta/_journal.json')
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as Journal
  const last = journal.entries.findIndex((entry) => entry.tag === tag)
  if (last < 0) throw new Error('Missing fixture migration')
  await writeFile(
    journalPath,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, last + 1) }),
  )
}

export const previousHash = (password: string) =>
  hash(password, { memoryCost: 19_456, timeCost: 2, parallelism: 1, outputLen: 32 })

export const bridgeDatabase = async (url: string) => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-manual-'))
  const client = createClient({ url })
  const db = drizzle(client, { schema })
  try {
    await migrationsUpTo(dir, '0010_expand_web_storage')
    await migrate(db, { migrationsFolder: dir })
    await backfillServingSizeKeys(db)
    return { db, close: () => client.close() }
  } catch (error) {
    client.close()
    throw error
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
