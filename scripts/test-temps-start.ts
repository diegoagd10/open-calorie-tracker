import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { prepareTempsDatabase, readTempsSettings, requireVolumes } from './temps-start.ts'

function workspace(t: TestContext) {
  const root = mkdtempSync(join(import.meta.dirname, '.temps-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return (name: string) => {
    const directory = join(root, name)
    mkdirSync(directory)
    return directory
  }
}

await test('reads exact authentication settings only from the scoped files', (t) => {
  const secrets = workspace(t)('secrets')
  const put = (name: string, value: string) => writeFileSync(join(secrets, name), value)
  const common = {
    JWT_SECRET: ' synthetic JWT secret with intentional spaces ',
    JWT_ISSUER: 'custom-issuer',
    JWT_AUDIENCE: 'custom-audience',
    API_KEY_SECRET: 'synthetic API key encryption secret',
    OCT_WEB_SECRET: 'synthetic independent web auth secret',
    OCT_MCP_OAUTH: 'off',
    TRUST_PROXY: 'loopback, uniquelocal',
    OPEN_FOOD_FACTS_USER_AGENT: 'Synthetic/1.0 (https://example.invalid)',
  }
  for (const [name, value] of Object.entries(common)) put(name, value)
  put('JWT_ISSUER', common.JWT_ISSUER + '\r\n')
  assert.deepEqual(readTempsSettings(secrets, {}), common)
  put('JWT_ISSUER', 'two\nlines')
  assert.throws(() => readTempsSettings(secrets, {}), /JWT_ISSUER/)
  put('JWT_ISSUER', common.JWT_ISSUER)
  assert.throws(() => readTempsSettings(secrets, { JWT_SECRET: 'ambient' }), /JWT_SECRET/)

  put('OCT_MCP_OAUTH', 'granular')
  const oauth = {
    OCT_PUBLIC_API_ORIGIN: 'https://mcp.example.invalid',
    OCT_ISSUER_SECRET: 'synthetic independent issuer secret',
    OCT_TOKEN_HASH_KEY: 'synthetic independent token hash key',
    OCT_READER_ID: `oct_reader_${'a'.repeat(43)}`,
    OCT_READER_SECRET: 'b'.repeat(43),
  }
  for (const [name, value] of Object.entries(oauth)) put(name, value)
  assert.deepEqual(readTempsSettings(secrets, {}), {
    ...common,
    ...oauth,
    OCT_MCP_OAUTH: 'granular',
  })
  rmSync(join(secrets, 'OCT_READER_SECRET'))
  assert.throws(() => readTempsSettings(secrets, {}), /OCT_READER_SECRET/)
  put('OCT_READER_SECRET', ' \n')
  assert.throws(() => readTempsSettings(secrets, {}), /OCT_READER_SECRET/)
})

function fixture(t: TestContext) {
  const directory = workspace(t)
  const data = directory('data')
  const backups = directory('backups')
  const migrations = directory('migrations')
  const file = join(data, 'sqlite.db')
  const db = new DatabaseSync(file)
  t.after(() => db.close())
  const journal = join(migrations, 'meta')
  mkdirSync(journal)
  const apply = (when: number, sql: string) => {
    db.exec(sql)
    db.prepare('INSERT INTO __drizzle_migrations VALUES (?, ?)').run(
      when,
      createHash('sha256').update(sql).digest('hex'),
    )
    writeFileSync(join(migrations, `${when}.sql`), sql)
  }
  const manifest = (...times: number[]) => {
    writeFileSync(
      join(journal, '_journal.json'),
      JSON.stringify({ entries: times.map((when) => ({ when, tag: String(when) })) }),
    )
  }

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA wal_autocheckpoint = 0;
    CREATE TABLE __drizzle_migrations (created_at INTEGER, hash TEXT);
  `)
  apply(
    1,
    `CREATE TABLE users (id INTEGER PRIMARY KEY, password TEXT);
     CREATE TABLE diary (owner INTEGER REFERENCES users(id));
     INSERT INTO users VALUES (1, 'original');
     INSERT INTO diary VALUES (1);`,
  )
  manifest(1)
  return {
    data,
    file,
    backups,
    migrations,
    db,
    apply,
    manifest,
    prepare: () => prepareTempsDatabase(data, backups, migrations),
  }
}

function password(db: DatabaseSync) {
  return db.prepare('SELECT password FROM users WHERE id = 1').get()?.['password']
}

await test('backs up committed WAL and rolls compatible code back on the current data', async (t) => {
  const { data, file, backups, migrations, db, prepare } = fixture(t)
  assert.ok(statSync(`${file}-wal`).size > 0)
  mkdirSync(join(backups, '.pending-abc123'))
  const writer = await prepare()
  try {
    const blocked = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `const { prepareTempsDatabase } = await import(process.argv[1]);
         (await prepareTempsDatabase(...process.argv.slice(2))).close();`,
        new URL('./temps-start.ts', import.meta.url).href,
        data,
        backups,
        migrations,
      ],
      { encoding: 'utf8' },
    )
    assert.equal(blocked.status, 1)
    assert.match(blocked.stderr, /database is locked/)
  } finally {
    writer.close()
  }

  const [name] = readdirSync(backups)
  assert.ok(name && name.endsWith('.db'))
  assert.equal(readdirSync(backups).length, 1)
  const path = join(backups, name)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert.equal(statSync(data).mode & 0o777, 0o700)
  assert.equal(statSync(backups).mode & 0o777, 0o700)
  const restored = new DatabaseSync(path, { readOnly: true })
  try {
    assert.equal(password(restored), 'original')
    assert.equal(restored.prepare('PRAGMA journal_mode').get()?.['journal_mode'], 'delete')
    assert.equal(restored.prepare('SELECT count(*) FROM diary').get()?.['count(*)'], 1)
    db.exec("UPDATE users SET password = 'after release'")
    const rollback = await prepare()
    rollback.close()
    assert.equal(password(db), 'after release')
    assert.equal(password(restored), 'original')
  } finally {
    restored.close()
  }
})

await test('blocks recovery on a newer migration and lets a compatible release use the latest data', async (t) => {
  const { db, backups, apply, manifest, prepare } = fixture(t)
  const before = await prepare()
  before.close()
  apply(2, "ALTER TABLE diary ADD COLUMN note TEXT; UPDATE users SET password = 'after release';")
  await assert.rejects(prepare(), /migration history/)
  assert.equal(password(db), 'after release')
  assert.equal(readdirSync(backups).length, 1)
  manifest(1, 2)
  const compatible = await prepare()
  compatible.close()
  assert.equal(password(db), 'after release')
  assert.equal(readdirSync(backups).length, 2)
})

await test('refuses missing, invalid and unbacked databases without creating a fresh database', async (t) => {
  const directory = workspace(t)
  const data = directory('data')
  const backups = directory('backups')
  await assert.rejects(prepareTempsDatabase(data, backups, directory('migrations')), /Import/)
  assert.deepEqual(readdirSync(data), [])
  const path = join(data, 'sqlite.db')
  writeFileSync(path, 'not a database')
  await assert.rejects(prepareTempsDatabase(data, backups, data), /database/)
  assert.deepEqual(readdirSync(backups), [])

  const healthy = fixture(t)
  rmSync(healthy.backups, { recursive: true })
  writeFileSync(healthy.backups, 'not a directory')
  await assert.rejects(healthy.prepare(), /volume directory/)
  assert.equal(password(healthy.db), 'original')
})

await test('rejects broken foreign keys and removes only excess managed backups', async (t) => {
  const { db, backups, prepare } = fixture(t)
  db.exec('PRAGMA foreign_keys = OFF; INSERT INTO diary VALUES (2)')
  await assert.rejects(prepare(), /foreign_key_check/)
  assert.deepEqual(readdirSync(backups), [])
  db.exec('DELETE FROM diary WHERE owner = 2')
  writeFileSync(join(backups, 'operator-copy.db'), '')
  for (let i = 0; i < 11; i++) {
    db.exec('INSERT INTO diary VALUES (1)')
    const writer = await prepare()
    writer.close()
  }
  const retained = readdirSync(backups)
  assert.equal(retained.length, 11)
  assert.ok(retained.includes('operator-copy.db'))
})

await test('requires both volume mounts even if directories exist in the image', () => {
  const data = '51 40 0:9 /example /app/data rw'
  const backups = '52 40 0:9 /example /app/backups rw'
  assert.throws(() => requireVolumes(data), /backups/)
  assert.throws(() => requireVolumes(backups), /data/)
  requireVolumes(data + '\n' + backups)
})

await test('retains earlier snapshots on identical retries and refuses an empty user table', async (t) => {
  const { db, backups, prepare } = fixture(t)
  ;(await prepare()).close()
  db.exec('INSERT INTO diary VALUES (1)')
  for (let i = 0; i < 12; i++) {
    const writer = await prepare()
    writer.close()
  }
  assert.equal(readdirSync(backups).length, 2)
  db.exec('DELETE FROM diary; DELETE FROM users')
  await assert.rejects(prepare(), /existing user/)
  assert.equal(readdirSync(backups).length, 2)
})

await test('keeps snapshots in write order when the clock stalls or moves back', async (t) => {
  const { db, backups, prepare } = fixture(t)
  let now = 1_800_000_000_000
  t.mock.method(Date, 'now', () => now)
  for (let count = 1; count <= 12; count++) {
    const writer = await prepare()
    writer.close()
    if (count === 6) now -= 1000
    const retry = await prepare()
    retry.close()
    db.exec('INSERT INTO diary VALUES (1)')
  }
  const counts = readdirSync(backups)
    .sort()
    .map((name) => {
      const copy = new DatabaseSync(join(backups, name), { readOnly: true })
      try {
        return copy.prepare('SELECT count(*) AS n FROM diary').get()?.['n']
      } finally {
        copy.close()
      }
    })
  assert.deepEqual(counts, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
})
