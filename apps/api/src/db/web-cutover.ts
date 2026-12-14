import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { sql } from 'drizzle-orm'
import type { AppConfig } from '../config/config.js'
import type { Database } from './database.js'

type Store = Database['db']

export const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url))
const STORAGE_MIGRATION = 1797265073712
export const CUTOVER_MIGRATION = STORAGE_MIGRATION + 1

const fail = () => {
  throw new Error('The database is not ready for web authentication')
}

const requireJournal = async (db: Store, until: number) => {
  const expected = readMigrationFiles({ migrationsFolder }).filter(
    ({ folderMillis }) => folderMillis <= until,
  )
  const rows = await db.all<{ hash: string; created_at: number }>(
    sql`SELECT hash,created_at FROM __drizzle_migrations WHERE created_at<=${until} ORDER BY created_at`,
  )
  if (
    expected.length !== rows.length ||
    expected.some(
      ({ hash, folderMillis }, i) => rows[i]?.hash !== hash || rows[i]?.created_at !== folderMillis,
    )
  )
    fail()
}

const requireIntegrity = async (db: Store) => {
  const row = await db.get<{ integrity_check: string }>(sql`PRAGMA integrity_check`)
  if (row?.integrity_check !== 'ok' || (await db.all(sql`PRAGMA foreign_key_check`)).length) fail()
}

export const assertManualSchema = async (db: Store) => {
  await requireIntegrity(db)
  await requireJournal(db, STORAGE_MIGRATION)
  const ready = await db.get<{ ok: number }>(sql`SELECT
    (SELECT count(*) FROM pragma_table_info('users') WHERE name IN
      ('password_hash','display_username','name','email','email_verified','image','created_at','updated_at')) = 8
    AND NOT EXISTS (SELECT 1 FROM sqlite_schema WHERE name = 'oct_cutover')
    AND NOT EXISTS (SELECT 1 FROM users WHERE email IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM ba_account)
    AND NOT EXISTS (SELECT 1 FROM ba_session)
    AND NOT EXISTS (SELECT 1 FROM ba_verification)
    AND NOT EXISTS (SELECT 1 FROM __drizzle_migrations WHERE created_at >= ${CUTOVER_MIGRATION})
    AND EXISTS (SELECT 1 FROM __drizzle_migrations WHERE created_at = ${STORAGE_MIGRATION}) AS ok`)
  if (!ready?.ok) fail()
}

const canonical = (value: string | undefined, bytes: number) => {
  if (!value) return false
  const decoded = Buffer.from(value, 'base64')
  return decoded.length === bytes && decoded.toString('base64').replace(/=+$/, '') === value
}

const supported = (hash: string) => {
  const parts = hash.split('$')
  return (
    parts.length === 6 &&
    parts.slice(0, 4).join('$') === '$argon2id$v=19$m=19456,t=2,p=1' &&
    canonical(parts[4], 16) &&
    canonical(parts[5], 32)
  )
}

export const assertReadyForCutover = async (db: Store, config: AppConfig) => {
  if (!config.webSecret) throw new Error('OCT_WEB_SECRET is required for web authentication')
  await assertManualSchema(db)
  const owners = await db.all<{ id: number; username: string; password_hash: string }>(
    sql`SELECT id, username, password_hash FROM users`,
  )
  for (const { id, username, password_hash } of owners) {
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !/^[a-z0-9]{1,32}$/.test(username) ||
      !supported(password_hash)
    )
      fail()
  }
}

export const assertConverted = async (db: Store): Promise<number> => {
  await requireIntegrity(db)
  await requireJournal(db, CUTOVER_MIGRATION)
  const [mark] = await db.all<{ cutoff: number }>(sql`
    SELECT cutoff FROM oct_cutover
    WHERE id = 1 AND cutoff BETWEEN 1 AND unixepoch()
      AND (SELECT count(*) FROM oct_cutover) = 1
      AND EXISTS (SELECT 1 FROM __drizzle_migrations WHERE created_at = ${CUTOVER_MIGRATION})
      AND NOT EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name = 'password_hash')
      AND (SELECT count(*) FROM pragma_table_info('users') WHERE name IN
        ('id','username','display_username','name','email','email_verified','image','created_at','updated_at')) = 9
      AND (SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN ('ba_session','ba_verification')) = 2
      AND EXISTS (SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name = 'first_signup')
      AND (SELECT count(*) FROM ba_account) = (SELECT count(*) FROM users)
      AND NOT EXISTS (
        SELECT 1 FROM users u LEFT JOIN ba_account a ON a.user_id = u.id
        WHERE a.account_id IS NOT CAST(u.id AS text) OR a.provider_id IS NOT 'credential'
          OR a.password IS NULL OR a.password = '' OR u.email IS NULL OR u.name IS NULL
      )
  `)
  if (!mark || !Number.isSafeInteger(mark.cutoff)) return fail()
  return mark.cutoff
}
