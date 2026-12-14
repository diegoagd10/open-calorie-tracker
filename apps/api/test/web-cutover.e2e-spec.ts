import { createBridgeApp } from './bridge-app.js'
import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { hashPassword } from '../src/auth/password.js'
import { BetterAuthWebProvider } from '../src/auth/web/better-auth/provider.js'
import { UsersService } from '../src/users/users.service.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV } from './app.js'
import { rehearseCutover } from './web-cutover.js'

const config = AppConfig.fromEnv({ ...TEST_ENV, OCT_WEB_SECRET: randomBytes(32).toString('hex') })
let app: Awaited<ReturnType<typeof createBridgeApp>>
let instance: Database
let db: Database['db']

beforeEach(async () => {
  app = await createBridgeApp(config)
  instance = app.get(Database)
  db = instance.db
})
afterEach(() => app.close())

const currentState = async () =>
  JSON.stringify(
    await Promise.all([
      db.all(sql`SELECT * FROM users ORDER BY id`),
      db.all(sql`SELECT * FROM ba_account ORDER BY id`),
      db.all(sql`SELECT * FROM water_entries ORDER BY id`),
      db.all(sql`SELECT * FROM __drizzle_migrations ORDER BY created_at`),
      db.all(sql`SELECT type, name, sql FROM sqlite_schema ORDER BY name`),
    ]),
  )
const addOwner = async (id: number, name: string, phc: string) => {
  await db.run(sql`INSERT INTO users (id, username, password_hash) VALUES (${id}, ${name}, ${phc})`)
}
const hasColumn = async () => {
  const columns = await db.all<{ name: string }>(sql`PRAGMA table_info(users)`)
  return columns.some(({ name }) => name === 'password_hash')
}
const hash = () => hashPassword(randomBytes(24).toString('hex'))

describe('web cutover rehearsal', () => {
  it('marks an empty installation once', async () => {
    const start = Math.floor(Date.now() / 1000)
    await rehearseCutover(db, config)
    expect(await hasColumn()).toBe(false)
    const markers = await db.all<{ cutoff: number }>(sql`SELECT cutoff FROM oct_cutover`)
    expect(markers).toHaveLength(1)
    expect(markers[0]?.cutoff).toBeGreaterThanOrEqual(start)
    expect(markers[0]?.cutoff).toBeLessThanOrEqual(Math.floor(Date.now() / 1000))
    expect(await db.all(sql`SELECT id FROM ba_account`)).toEqual([])
    const state = await currentState()
    await rehearseCutover(db, config)
    expect((await currentState()) === state).toBe(true)
  })

  it('copies the last hash of the active and inactive owners, preserving ids, diary and constraints', async () => {
    const inactive = await hash()
    await addOwner(4, 'a', inactive)
    await db.run(sql`INSERT INTO water_entries(user_id,amount,logged_at) VALUES(4,8,1)`)
    await addOwner(90, 'x'.repeat(32), await hash())
    const latest = await hash()
    await db.run(sql`UPDATE users SET password_hash=${latest} WHERE id=90`)
    await rehearseCutover(db, config)
    expect(await hasColumn()).toBe(false)
    const rows = await db.all<{
      id: number
      account_id: string
      email: string
      password: string
    }>(sql`
      SELECT u.id,a.account_id,u.email,a.password FROM users u JOIN ba_account a ON a.user_id=u.id
      WHERE a.provider_id='credential' AND u.email_verified=0 AND u.name=u.username
        AND u.display_username=u.username AND u.created_at>0 AND u.updated_at>0
      ORDER BY u.id`)
    expect(rows.map(({ id, account_id, email }) => [id, account_id, email])).toEqual([
      [4, '4', 'oct-4@oct.invalid'],
      [90, '90', 'oct-90@oct.invalid'],
    ])
    expect(rows[0]?.password === inactive).toBe(true)
    expect(rows[1]?.password === latest).toBe(true)
    expect(await db.all(sql`SELECT user_id, amount FROM water_entries`)).toEqual([
      { user_id: 4, amount: 8 },
    ])
    expect(await db.all(sql`PRAGMA foreign_key_check`)).toEqual([])
    await expect(
      db.run(sql`INSERT INTO users(username,email) VALUES('third','owner@oct.invalid')`),
    ).rejects.toThrow()
    const state = await currentState()
    await rehearseCutover(db, config)
    expect((await currentState()) === state).toBe(true)
  })

  it('lets an inactive owner use the latest password through the native provider', async () => {
    const password = randomBytes(24).toString('hex')
    await addOwner(55, 'oldowner', await hashPassword(password))
    await rehearseCutover(db, config)
    if (!config.webSecret) throw new Error('Missing fixture secret')
    const provider = new BetterAuthWebProvider(
      instance,
      config.webSecret,
      new UsersService(instance),
    )
    const session = await provider.signIn({ username: 'OldOwner', password })
    expect(session?.actor.userId).toBe(55)
    if (!session) throw new Error('Missing fixture session')
    await provider.end(session)
    expect(await provider.resolve(session.credential)).toBeNull()
    expect(await db.all(sql`SELECT id FROM ba_session`)).toEqual([])
  })

  it.each([
    'missing-credential',
    'different-account',
    'invalid-marker',
    'missing-journal',
  ] as const)('rejects a converted database with %s', async (cause) => {
    await addOwner(18, 'inactive', await hash())
    await rehearseCutover(db, config)
    if (cause === 'missing-credential') await db.run(sql`DELETE FROM ba_account`)
    if (cause === 'different-account')
      await db.run(sql`UPDATE ba_account SET account_id='different'`)
    if (cause === 'invalid-marker')
      await db.run(sql`UPDATE oct_cutover SET cutoff=unixepoch()+3600`)
    if (cause === 'missing-journal')
      await db.run(
        sql`DELETE FROM __drizzle_migrations WHERE created_at=(SELECT max(created_at) FROM __drizzle_migrations)`,
      )
    const state = await currentState()
    await expect(rehearseCutover(db, config)).rejects.toThrow()
    expect((await currentState()) === state).toBe(true)
  })

  it.each(['before-copy', 'after-copy', 'after-drop', 'after-marker'] as const)(
    'rolls back %s including the migration journal',
    async (fault) => {
      await addOwner(1, 'a', await hash())
      const state = await currentState()
      await expect(rehearseCutover(db, config, fault)).rejects.toThrow()
      expect((await currentState()) === state).toBe(true)
      await rehearseCutover(db, config)
      expect(await hasColumn()).toBe(false)
    },
  )

  it.each([
    'missing-secret',
    'bad-name',
    'bad-id',
    'unknown-phc',
    'bad-salt',
    'bad-tag',
    'unexpected-account',
    'hash-mismatch',
    'orphan',
  ] as const)('refuses %s without mutating the original', async (cause) => {
    const phc = await hash()
    const broken =
      cause === 'bad-salt'
        ? phc.split('$').with(4, 'bad').join('$')
        : cause === 'bad-tag'
          ? phc + '='
          : cause === 'unknown-phc'
            ? phc.replace('v=19', 'v=16')
            : phc
    await addOwner(cause === 'bad-id' ? 0 : 1, cause === 'bad-name' ? 'MixedCase' : 'ana', broken)
    if (cause === 'unexpected-account')
      await db.run(sql`
      INSERT INTO ba_account(user_id,account_id,provider_id,created_at,updated_at)
      VALUES(1,'1','credential',1,1)`)
    if (cause === 'hash-mismatch')
      await db.run(sql`
      CREATE TRIGGER tamper AFTER INSERT ON ba_account BEGIN UPDATE ba_account SET password='x'; END`)
    if (cause === 'orphan') {
      await db.run(sql`PRAGMA foreign_keys=OFF`)
      await db.run(sql`INSERT INTO water_entries(user_id,amount,logged_at) VALUES(55,8,1)`)
      await db.run(sql`PRAGMA foreign_keys=ON`)
    }
    const state = await currentState()
    await expect(
      rehearseCutover(
        db,
        cause === 'missing-secret'
          ? Object.assign(AppConfig.fromEnv(TEST_ENV), { webSecret: '' })
          : config,
      ),
    ).rejects.toThrow()
    expect((await currentState()) === state).toBe(true)
  })
})
