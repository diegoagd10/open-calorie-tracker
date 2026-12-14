import { bridgeDatabase, previousHash } from './bridge-database.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import request from 'supertest'
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV, signAccessToken, withBearer } from './app.js'
import { createConvertedApp } from './converted-web.js'
import { rehearseCutover } from './web-cutover.js'

const username = 'ana'
const password = randomUUID()
const fixture = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-bridge-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const config = AppConfig.fromEnv({
    ...TEST_ENV,
    DATABASE_URL: `file:${join(dir, 'bridge.db')}`,
    OCT_WEB_SECRET: randomBytes(32).toString('hex'),
  })
  const manual = await bridgeDatabase(config.databaseUrl)
  onTestFinished(manual.close)
  const digest = await previousHash(password)
  await manual.db.run(sql`INSERT INTO users(username,password_hash) VALUES(${username},${digest})`)
  return { config, manual }
}

const migrated = async () => {
  const { config, manual } = await fixture()
  const cutoff = await rehearseCutover(manual.db, config)
  manual.close()
  const previous = await signAccessToken({ expiresAt: cutoff + 60 })
  const missingOwner = await signAccessToken({ subject: '2', expiresAt: cutoff + 60 })
  const app = await createConvertedApp(config)
  onTestFinished(() => app.close())
  const database = app.get(Database)
  const http = () => request(app.getHttpServer())
  const login = (value: string) => http().post('/v1/login').send({ username, password: value })
  const change = (currentPassword: string, newPassword: string, token = previous) =>
    withBearer(http().put('/v1/settings/password'), token).send({
      currentPassword,
      newPassword,
      confirmPassword: newPassword,
    })
  const count = async () =>
    (await database.db.get<{ n: number }>(sql`SELECT count(*) AS n FROM ba_session`))?.n
  return { app, database, config, previous, missingOwner, cutoff, http, login, change, count }
}

describe('web sessions after migration', () => {
  it('lets an inactive owner use the previous password through the native provider', async () => {
    const { app, count } = await migrated()
    const provider = app.get(WebProvider)
    const session = await provider.signIn({ username: username.toUpperCase(), password })
    expect(session?.actor.userId).toBe(1)
    if (!session) throw new Error('Missing fixture session')
    expect(session.credential.startsWith('oct_web_')).toBe(true)
    await provider.end(session)
    expect(await provider.resolve(session.credential)).toBeNull()
    expect(await count()).toBe(0)
  })

  it.each([
    ['marker with manual schema', false, 'CREATE TABLE oct_cutover (id INTEGER, cutoff INTEGER)'],
    [
      'modified journal',
      true,
      "UPDATE __drizzle_migrations SET hash='other' WHERE created_at=1797265073713",
    ],
    ['missing marker', true, 'DROP TABLE oct_cutover'],
    ['future cutoff', true, 'UPDATE oct_cutover SET cutoff = unixepoch() + 3600'],
    ['unpaired owner', true, 'DELETE FROM ba_account'],
  ] as const)('refuses a partial conversion with %s', async (_case, converted, statement) => {
    const { manual, config } = await fixture()
    if (converted) await rehearseCutover(manual.db, config)
    await manual.db.run(sql.raw(statement))
    manual.close()
    const reopen = Database.connect(config.databaseUrl, config.webSecret).then((next) =>
      next.close(),
    )
    await expect(reopen).rejects.toThrow('not ready')
  })

  it('refuses a converted database without its own web secret', async () => {
    const { config, manual } = await fixture()
    await rehearseCutover(manual.db, config)
    manual.close()
    const reopen = Database.connect(config.databaseUrl, '').then((next) => next.close())
    await expect(reopen).rejects.toThrow('OCT_WEB_SECRET')
  })

  it('keeps the native session and original cutoff through password changes and restart', async () => {
    const { app, config, database, previous, missingOwner, cutoff, login, change, http, count } =
      await migrated()
    expect(await database.db.query.users.findMany()).toMatchObject([{ username }])
    for (const token of [previous, missingOwner]) {
      await withBearer(http().get('/v1/session'), token).expect(200, { state: 'anonymous' })
      await withBearer(http().get('/v1/serving-sizes'), token).expect(401)
      await withBearer(http().post('/v1/logout'), token).expect(204)
    }
    const { accessToken } = (await login(password).expect(200)).body as { accessToken: string }
    expect(accessToken.startsWith('oct_web_')).toBe(true)
    const next = randomUUID()
    await change(password, next).expect(401)
    await change(randomUUID(), next, accessToken).expect(403)
    await change(password, next, accessToken).expect(204)
    expect(await count()).toBe(1)
    await app.close()
    const reopened = await createConvertedApp(config)
    onTestFinished(() => reopened.close())
    const restarted = request(reopened.getHttpServer())
    await withBearer(restarted.get('/v1/settings/profile'), previous).expect(401)
    await withBearer(restarted.get('/v1/settings/profile'), accessToken).expect(200, { username })
    await withBearer(restarted.post('/v1/logout'), accessToken).expect(204)
    await withBearer(restarted.get('/v1/settings/profile'), accessToken).expect(401)
    await restarted.post('/v1/login').send({ username, password }).expect(401)
    const fresh = await restarted.post('/v1/login').send({ username, password: next }).expect(200)
    await withBearer(
      restarted.post('/v1/logout'),
      (fresh.body as { accessToken: string }).accessToken,
    ).expect(204)
    expect(await reopened.get(Database).db.get(sql`SELECT cutoff FROM oct_cutover`)).toEqual({
      cutoff,
    })
  })

  it('keeps rejected tokens out of the login failure budget', async () => {
    const { login, change, count } = await migrated()
    for (let i = 0; i < 5; i++) await change(randomUUID(), randomUUID()).expect(401)
    expect(await count()).toBe(0)
    await login(password).expect(200)
  })

  it('never opens a temporary session or dispatches a password change for a JWT', async () => {
    const { app, change, count } = await migrated()
    const web = app.get(WebProvider)
    const signIn = vi.spyOn(web, 'signIn')
    const passwordChange = vi.spyOn(web, 'changePassword')
    await change(password, randomUUID()).expect(401)
    expect(signIn).not.toHaveBeenCalled()
    expect(passwordChange).not.toHaveBeenCalled()
    expect(await count()).toBe(0)
  })
})
