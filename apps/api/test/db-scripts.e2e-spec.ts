import { convertOffline } from '../src/db/offline-cutover.js'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@libsql/client'
import { sql } from 'drizzle-orm'
import {
  chmod,
  symlink,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test'
import { AppConfig } from '../src/config/config.js'
import { rehearseCutover } from './web-cutover.js'
import { TEST_ENV } from './app.js'
import { bridgeDatabase, previousHash } from './bridge-database.js'
import { Database } from '../src/db/database.js'

const apiDir = fileURLToPath(new URL('..', import.meta.url))

// oxlint-disable-next-line local/no-comments
// Not dist: `nest build` empties dist, which would pull it from under the API that the web tests
// start from there. A direct child of apps/api, so the build still finds drizzle/ and node_modules.
const BUILD_DIR = 'dist-test'

const PASSWORD = 'correct-horse-battery-staple'

const BUILD_TIMEOUT_MS = 60_000

const exec = (command: string[], env: Record<string, string> = {}) => {
  const [bin = '', ...args] = command
  return promisify(execFile)(bin, args, { cwd: apiDir, env: { ...process.env, ...env } })
}

describe('database scripts (e2e)', () => {
  let dataDir: string
  let databaseUrl: string

  // oxlint-disable-next-line local/no-comments
  // Builds once, the way `nest build` does for the db:seed and db:reset scripts. Not incremental:
  // the build info file is shared with `nest build` and would skip emitting into a fresh folder.
  beforeAll(async () => {
    await exec([
      'pnpm',
      'exec',
      'tsc',
      '-p',
      'tsconfig.build.json',
      '--outDir',
      BUILD_DIR,
      '--incremental',
      'false',
    ])
  }, BUILD_TIMEOUT_MS)

  afterAll(async () => {
    await rm(join(apiDir, BUILD_DIR), { recursive: true, force: true })
  })

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'open-calorie-tracker-db-scripts-test-'))
    databaseUrl = `file:${join(dataDir, 'sqlite.db')}`
  })

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true })
  })

  const run = (
    script: 'seed' | 'reset' | 'cutover' | 'provision-reader',
    env: Record<string, string> = {},
  ) =>
    exec(['node', `${BUILD_DIR}/${script}`], {
      OCT_WEB_SECRET: TEST_ENV.OCT_WEB_SECRET,
      DATABASE_URL: databaseUrl,
      ...env,
    })

  const stderrOf = (failure: unknown) =>
    String((failure as { stderr?: unknown } | undefined)?.stderr)

  const seed = (username: string) =>
    run('seed', { SEED_USER_USERNAME: username, SEED_USER_PASSWORD: PASSWORD })

  const storedUsernames = async () => {
    const database = await Database.connect(databaseUrl, TEST_ENV.OCT_WEB_SECRET)
    try {
      return (await database.db.query.users.findMany()).map((user) => user.username)
    } finally {
      database.close()
    }
  }

  describe('converted fixtures', () => {
    const secret = randomBytes(32).toString('hex')
    const seedConverted = (username: string) =>
      run('seed', {
        OCT_WEB_SECRET: secret,
        SEED_USER_USERNAME: username,
        SEED_USER_PASSWORD: PASSWORD,
      })

    const summary = async () => {
      const database = await Database.connect(databaseUrl, secret)
      try {
        return await database.db.get(sql`SELECT (SELECT count(*) FROM users) AS owners,
          (SELECT count(*) FROM ba_account WHERE provider_id='credential') AS accounts,
          (SELECT count(*) FROM ba_session) AS sessions`)
      } finally {
        database.close()
      }
    }

    beforeEach(async () => {
      const config = AppConfig.fromEnv({
        ...TEST_ENV,
        DATABASE_URL: databaseUrl,
        OCT_WEB_SECRET: secret,
      })
      const manual = await bridgeDatabase(databaseUrl)
      try {
        await rehearseCutover(manual.db, config)
      } finally {
        manual.close()
      }
      await seedConverted('ana')
      await seedConverted('bob')
    })

    it('seeds and resets converted fixtures without opening a web session', async () => {
      expect(await summary()).toEqual({ owners: 2, accounts: 2, sessions: 0 })
      await seedConverted('ANA')
      expect(await summary()).toEqual({ owners: 2, accounts: 2, sessions: 0 })
      await run('reset', { OCT_WEB_SECRET: secret })
      expect(await summary()).toEqual({ owners: 0, accounts: 0, sessions: 0 })
    })
  })

  describe('offline web cutover', () => {
    const digest = (input: string | Buffer) => createHash('sha256').update(input).digest('hex')
    const image = 'sha256:' + digest('disposable bridge image')
    const secret = randomBytes(32).toString('hex')
    const path = () => join(dataDir, 'sqlite.db')
    const state = () => join(dataDir, 'deploy')
    const pending = () => join(state(), 'pending')
    const environment = (overrides: Record<string, string> = {}) => ({
      ...TEST_ENV,
      DATABASE_URL: databaseUrl,
      OCT_WEB_SECRET: secret,
      OCT_CUTOVER_STATE: state(),
      OCT_P14_IMAGE: image,
      ...overrides,
    })

    const command = (overrides: Record<string, string> = {}) =>
      run('cutover', environment(overrides))

    beforeEach(async () => {
      const bridge = await bridgeDatabase(databaseUrl)
      try {
        const passwordHash = await previousHash(PASSWORD)
        await bridge.db.run(
          sql`INSERT INTO users(username,password_hash) VALUES('ana',${passwordHash})`,
        )
      } finally {
        bridge.close()
      }
      await mkdir(state(), { mode: 0o700 })
    })

    const present = async (seconds = 60, id = randomUUID()) => {
      const { dev, ino } = await stat(path(), { bigint: true })
      const database = `${dev}:${ino}:${digest(await readFile(path()))}`
      const now = Math.floor(Date.now() / 1000)
      const prepared = JSON.stringify({ id, image, database, preparedAt: now - 30 })
      const approval = JSON.stringify({
        preparation: digest(prepared),
        issuedAt: now - 20,
        expiresAt: now + seconds,
      })
      await mkdir(pending(), { mode: 0o700 })
      await writeFile(join(pending(), 'prepared.json'), prepared, { mode: 0o600 })
      await writeFile(join(pending(), 'approval.json'), approval, { mode: 0o600 })
      return id
    }

    it.each([
      'missing',
      'corrupt',
      'tampered',
      'public',
      'link',
      'wal',
      'journal',
      'future',
      'history',
    ] as const)('fails closed on a %s receipt or database', async (cause) => {
      if (cause === 'history') {
        const writer = createClient({ url: databaseUrl })
        await writer.execute(
          "UPDATE __drizzle_migrations SET hash='changed' WHERE created_at=1797265073712",
        )
        writer.close()
      }
      const id = await present()
      const receipt = join(pending(), 'approval.json')
      const ready = join(pending(), 'prepared.json')
      if (cause === 'missing') await rm(receipt)
      if (cause === 'corrupt') await writeFile(receipt, '{}')
      if (cause === 'tampered') await writeFile(ready, (await readFile(ready, 'utf8')) + ' ')
      if (cause === 'public') await chmod(receipt, 0o644)
      if (cause === 'link') {
        await rm(receipt)
        await symlink(ready, receipt)
      }
      if (cause === 'wal' || cause === 'journal') await writeFile(path() + '-' + cause, 'pending')
      if (cause === 'future') {
        const now = Math.floor(Date.now() / 1000)
        await writeFile(
          receipt,
          JSON.stringify({
            preparation: digest(await readFile(ready)),
            issuedAt: now + 60,
            expiresAt: now + 120,
          }),
        )
      }
      const before = await readFile(path())
      await expect(convertOffline(environment())).rejects.toThrow()
      expect(existsSync(pending())).toBe(false)
      await present(60, id)
      await expect(convertOffline(environment())).rejects.toThrow()
      expect(existsSync(pending())).toBe(false)
      expect((await readFile(path())).equals(before)).toBe(true)
    })

    it('requires explicit offline state even for a prepared database', async () => {
      await present()
      await expect(convertOffline(environment({ OCT_CUTOVER_STATE: '' }))).rejects.toThrow()
      await convertOffline(environment())
      expect(existsSync(pending())).toBe(false)
      await expect(convertOffline(environment())).rejects.toThrow()
    })

    it('keeps support tools out of a legacy database, even with pending approval', async () => {
      await present()
      const before = await readFile(path())
      const settings = { OCT_WEB_SECRET: secret, OCT_CUTOVER_STATE: state(), OCT_P14_IMAGE: image }
      await expect(
        run('seed', { ...settings, SEED_USER_USERNAME: 'new', SEED_USER_PASSWORD: PASSWORD }),
      ).rejects.toThrow()
      await expect(run('reset', settings)).rejects.toThrow()
      expect((await readFile(path())).equals(before)).toBe(true)
      expect(existsSync(pending())).toBe(true)
    })

    it('converts once and admits just one concurrent offline process', async () => {
      await present()
      const results = await Promise.allSettled([command(), command()])
      expect(results.filter((result) => result.status === 'fulfilled').length).toBe(1)
      expect(existsSync(pending())).toBe(false)
      const current = await Database.connect(databaseUrl, secret)
      try {
        expect(current.identity.cutoff).toBeGreaterThan(0)
        expect(await current.db.all(sql`SELECT user_id FROM ba_account`)).toEqual([{ user_id: 1 }])
      } finally {
        current.close()
      }
      await expect(command()).rejects.toThrow()
    })

    it('consumes expired approvals and refuses reused preparation', async () => {
      const id = await present(-1)
      const before = await readFile(path())
      await expect(command()).rejects.toThrow()
      expect(existsSync(pending())).toBe(false)
      await present(60, id)
      await expect(command()).rejects.toThrow()
      expect((await readFile(path())).equals(before)).toBe(true)
      await present()
      await command()
    })

    it('binds the approval to the retained image and exact database', async () => {
      await present()
      const before = await readFile(path())
      await expect(
        command({ OCT_P14_IMAGE: 'sha256:' + digest('another image') }),
      ).rejects.toThrow()
      expect(existsSync(pending())).toBe(false)
      const other = join(dataDir, 'copy.db')
      await copyFile(path(), other)
      await present()
      await expect(command({ DATABASE_URL: 'file:' + other })).rejects.toThrow()
      expect((await readFile(path())).equals(before)).toBe(true)
      expect((await readFile(other)).equals(before)).toBe(true)
    })

    it('refuses a later write and needs fresh preparation after a failed transaction', async () => {
      await present()
      const writer = createClient({ url: databaseUrl })
      await writer.execute("UPDATE users SET username='renamed'")
      writer.close()
      const before = await readFile(path())
      await expect(command()).rejects.toThrow()
      expect((await readFile(path())).equals(before)).toBe(true)
      const setup = createClient({ url: databaseUrl })
      await setup.execute(
        "CREATE TRIGGER fail_copy BEFORE INSERT ON ba_account BEGIN SELECT RAISE(ABORT,'private_failure'); END",
      )
      setup.close()
      await present()
      const failure: unknown = await command().catch((error: unknown) => error)
      expect(stderrOf(failure)).toContain('Web cutover stopped')
      expect(stderrOf(failure).includes('private_failure')).toBe(false)
      expect(existsSync(pending())).toBe(false)
      await expect(command()).rejects.toThrow()
      const check = createClient({ url: databaseUrl })
      try {
        const result = await check.execute(
          "SELECT count(*) AS n FROM pragma_table_info('users') WHERE name='password_hash'",
        )
        expect(result.rows[0]?.['n']).toBe(1)
      } finally {
        check.close()
      }
    })
  })

  describe('private OAuth reader provisioning', () => {
    const key = () => randomBytes(32).toString('hex')
    const prepare = () => ({
      ...TEST_ENV,
      DATABASE_URL: databaseUrl,
      OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
      OCT_ISSUER_SECRET: key(),
      OCT_TOKEN_HASH_KEY: key(),
      OCT_READER_FILE: join(dataDir, 'reader.json'),
    })
    it('registers once and only writes the credential to owner-private deployment state', async () => {
      const env = prepare()
      const initial = await run('provision-reader', env)
      const material = await readFile(env.OCT_READER_FILE)
      expect((await stat(env.OCT_READER_FILE)).mode & 0o777).toBe(0o600)
      const repeated = await run('provision-reader', env)
      expect((await readFile(env.OCT_READER_FILE)).equals(material)).toBe(true)
      for (const { stdout, stderr } of [initial, repeated]) {
        expect(stdout.trim() === 'OAuth reader verified').toBe(true)
        expect(stderr.length).toBe(0)
      }
      const database = await Database.connect(databaseUrl, env.OCT_WEB_SECRET)
      try {
        expect(
          await database.db.get(sql`SELECT
          (SELECT count(*) FROM issuer_oauth_client) AS clients,
          (SELECT count(*) FROM issuer_oauth_client_resource) AS links,
          (SELECT count(*) FROM issuer_user) AS subjects,
          (SELECT count(*) FROM users) AS owners`),
        ).toEqual({ clients: 1, links: 1, subjects: 0, owners: 0 })
      } finally {
        database.close()
      }
    })
    it('never prints issuer inputs or SQL when deployment state is invalid', async () => {
      const env = prepare()
      await writeFile(env.OCT_READER_FILE, env.OCT_ISSUER_SECRET, { mode: 0o600 })
      const failure: unknown = await run('provision-reader', env).catch((error: unknown) => error)
      expect(stderrOf(failure).trim() === 'OAuth reader provisioning failed').toBe(true)
      expect((await readFile(env.OCT_READER_FILE, 'utf8')) === env.OCT_ISSUER_SECRET).toBe(true)
    })
  })

  describe('db:reset', () => {
    it('deletes every user', async () => {
      await seed('ana')

      await run('reset')

      expect(await storedUsernames()).toEqual([])
    })

    it('refuses to run against a production database', async () => {
      await seed('ana')

      const failure: unknown = await run('reset', { NODE_ENV: 'production' }).catch(
        (error: unknown) => error,
      )

      expect(stderrOf(failure)).toContain('Refusing to reset a production database')
      expect(await storedUsernames()).toEqual(['ana'])
    })
  })
})
