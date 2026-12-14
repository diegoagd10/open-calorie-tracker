import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test'
import { TEST_ENV } from './app.js'
import { AppConfig } from '../src/config/config.js'
import { rehearseCutover } from './web-cutover.js'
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

  const run = (script: 'seed' | 'reset', env: Record<string, string> = {}) =>
    exec(['node', `${BUILD_DIR}/${script}`], { DATABASE_URL: databaseUrl, ...env })

  const stderrOf = (failure: unknown) =>
    String((failure as { stderr?: unknown } | undefined)?.stderr)

  const seed = (username: string) =>
    run('seed', { SEED_USER_USERNAME: username, SEED_USER_PASSWORD: PASSWORD })

  const storedUsernames = async () => {
    const database = await Database.connect(databaseUrl)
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
      const manual = await Database.connect(databaseUrl)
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
