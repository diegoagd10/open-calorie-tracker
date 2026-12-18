import { createHash } from 'node:crypto'
import {
  chmodSync,
  closeSync,
  createReadStream,
  fsyncSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'

const commonSettings = [
  'JWT_SECRET',
  'JWT_ISSUER',
  'JWT_AUDIENCE',
  'API_KEY_SECRET',
  'OCT_WEB_SECRET',
  'OCT_MCP_OAUTH',
  'TRUST_PROXY',
  'OPEN_FOOD_FACTS_USER_AGENT',
]
const oauthSettings = [
  'OCT_PUBLIC_API_ORIGIN',
  'OCT_ISSUER_SECRET',
  'OCT_TOKEN_HASH_KEY',
  'OCT_READER_ID',
  'OCT_READER_SECRET',
]

export function readTempsSettings(directory: string, ambient: NodeJS.ProcessEnv = process.env) {
  for (const name of [...commonSettings, ...oauthSettings]) {
    if (ambient[name] !== undefined) throw new Error(`Use an API-scoped file for ${name}`)
  }

  const settings: Record<string, string> = {}
  const load = (names: string[]) => {
    for (const name of names) {
      try {
        const bytes = readFileSync(join(directory, name))
        const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
          .decode(bytes)
          .replace(/\r?\n$/, '')
        if (!value.trim() || /[\r\n\0]/.test(value)) throw new Error()
        settings[name] = value
      } catch {
        throw new Error(`Missing or invalid API-scoped file: ${name}`)
      }
    }
  }
  load(commonSettings)
  if (settings['OCT_MCP_OAUTH'] !== 'off') load(oauthSettings)
  return settings
}

function verifySnapshot(path: string, migrations: string) {
  const db = new DatabaseSync(path)
  try {
    if (db.prepare('PRAGMA journal_mode = DELETE').get()?.['journal_mode'] !== 'delete') {
      throw new Error('SQLite backup needs a standalone database file')
    }
    if (db.prepare('PRAGMA integrity_check').get()?.['integrity_check'] !== 'ok') {
      throw new Error('SQLite backup failed integrity_check')
    }
    if (db.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('SQLite backup failed foreign_key_check')
    }

    if (!db.prepare('SELECT id FROM users LIMIT 1').get()) {
      throw new Error('Refusing an installation without an existing user')
    }
    const rows = db
      .prepare('SELECT created_at, hash FROM __drizzle_migrations ORDER BY created_at')
      .all()
    const { entries } = JSON.parse(
      readFileSync(join(migrations, 'meta/_journal.json'), 'utf8'),
    ) as {
      entries: { tag: string; when: number }[]
    }
    if (
      rows.length === 0 ||
      rows.some((row, index) => {
        const migration = entries[index]
        if (!migration || row['created_at'] !== migration.when) return true
        const sql = readFileSync(join(migrations, `${migration.tag}.sql`))
        return createHash('sha256').update(sql).digest('hex') !== row['hash']
      })
    ) {
      throw new Error('This API release cannot open the SQLite migration history')
    }
  } finally {
    db.close()
  }
}

function syncPath(path: string) {
  const fd = openSync(path, 'r')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

export function requireVolumes(mountInfo: string) {
  const mounts = new Set(mountInfo.split('\n').map((row) => row.split(' ')[4]))
  for (const path of ['/app/data', '/app/backups']) {
    if (!mounts.has(path)) throw new Error('Missing volume mount at ' + path)
  }
}

async function digest(path: string) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

export async function prepareTempsDatabase(data: string, backups: string, migrations: string) {
  const database = join(data, 'sqlite.db')
  const existing = lstatSync(database, { throwIfNoEntry: false })
  if (!existing?.isFile() || existing.size === 0) {
    throw new Error('Import the existing SQLite database before starting Temps')
  }
  for (const directory of [data, backups]) {
    if (!lstatSync(directory).isDirectory()) throw new Error('Expected a private volume directory')
    chmodSync(directory, 0o700)
  }

  const writer = new DatabaseSync(join(data, '.oct-writer-lock.db'))
  try {
    writer.exec('BEGIN EXCLUSIVE')
    chmodSync(database, 0o600)

    for (const name of readdirSync(backups)) {
      if (/^\.pending-[a-zA-Z0-9]{6}$/.test(name))
        rmSync(join(backups, name), { recursive: true, force: true })
    }

    const staging = mkdtempSync(join(backups, '.pending-'))
    try {
      const snapshot = join(staging, 'sqlite.db')
      const source = new DatabaseSync(database, { readOnly: true, timeout: 5_000 })
      try {
        await backup(source, snapshot)
      } finally {
        source.close()
      }
      chmodSync(snapshot, 0o600)
      verifySnapshot(snapshot, migrations)
      syncPath(snapshot)
      const previous = readdirSync(backups)
        .filter((name) => /^oct-\d{13}-[a-f0-9]{64}\.db$/.test(name))
        .sort()
        .reverse()
      const checksum = await digest(snapshot)
      const latest = previous[0]
      const duplicate = latest?.endsWith('-' + checksum + '.db')
      const lastStamp = Number(latest?.split('-')[1] ?? 0)
      const stamp = Math.max(Date.now(), lastStamp + 1)
      const published = duplicate && latest ? latest : 'oct-' + stamp + '-' + checksum + '.db'
      renameSync(snapshot, join(backups, published))
      syncPath(backups)
      if (!duplicate) {
        for (const old of previous.slice(9)) rmSync(join(backups, old))
      }
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
    return writer
  } catch (error) {
    writer.close()
    throw error
  }
}

if (import.meta.main) {
  process.umask(0o077)
  requireVolumes(readFileSync('/proc/self/mountinfo', 'utf8'))
  const settings = readTempsSettings('/run/secrets')
  const writer = await prepareTempsDatabase('/app/data', '/app/backups', '/app/drizzle')
  process.once('exit', () => writer.close())
  Object.assign(process.env, settings, { DATABASE_URL: 'file:/app/data/sqlite.db' })
  await import(new URL('./dist/main.js', import.meta.url).href)
}
