import { createBridgeApp } from './bridge-app.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import request from 'supertest'
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test'
import { AccessTokens } from '../src/auth/access-tokens.js'
import { userIdSchema } from '../src/auth/policy/actors.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { TEST_ENV, withBearer } from './app.js'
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
  const legacy = await createBridgeApp(config)
  onTestFinished(() => legacy.close())
  const manual = legacy.get(Database)
  return { config, manual }
}

const migrated = async () => {
  const { config, manual } = await fixture()
  const issue = (id: number) =>
    new AccessTokens(config).issueAccessToken({ kind: 'web', userId: userIdSchema.parse(id) })
  await seedUser(manual, { username, password })
  const previous = await issue(1)
  const missingOwner = await issue(2)
  const cutoff = await rehearseCutover(manual.db, config)
  manual.close()
  const app = await createConvertedApp(config)
  onTestFinished(() => app.close())
  const database = app.get(Database)
  const http = () => request(app.getHttpServer())
  const login = (value: string) => http().post('/v1/login').send({ username, password: value })
  const change = (currentPassword: string, newPassword: string) =>
    withBearer(http().put('/v1/settings/password'), previous).send({
      currentPassword,
      newPassword,
      confirmPassword: newPassword,
    })
  const count = async () =>
    (await database.db.get<{ n: number }>(sql`SELECT count(*) AS n FROM ba_session`))?.n
  return { app, database, config, previous, missingOwner, cutoff, http, login, change, count }
}

describe('web provider selection on restart', () => {
  it('reproduces the manual writer on an isolated bridge fixture', async () => {
    const { config, manual } = await fixture()
    manual.close()
    const app = await createBridgeApp(config)
    onTestFinished(() => app.close())
    const http = request(app.getHttpServer())
    const response = await http
      .post('/v1/register')
      .send({ username, password, confirmPassword: password })
      .expect(201)
    const { accessToken } = response.body as { accessToken: string }
    expect(accessToken.split('.').length).toBe(3)
    await withBearer(http.get('/v1/settings/profile'), accessToken).expect(200, { username })
    expect(await app.get(Database).db.get(sql`SELECT count(*) AS n FROM ba_account`)).toEqual({
      n: 0,
    })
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
    await seedUser(manual, { username, password })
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

  it('honors the old session, changes through a temporary native session and preserves the original cutoff', async () => {
    const { app, config, database, previous, missingOwner, cutoff, login, change, http, count } =
      await migrated()
    expect(await database.db.query.users.findMany()).toMatchObject([{ username }])
    await withBearer(http().get('/v1/session'), missingOwner).expect(200, { state: 'anonymous' })
    await withBearer(http().get('/v1/serving-sizes'), missingOwner).expect(401)
    await withBearer(http().get('/v1/session'), previous).expect(200, { state: 'authenticated' })
    const { accessToken } = (await login(password).expect(200)).body as { accessToken: string }
    expect(accessToken.startsWith('oct_web_')).toBe(true)
    const next = randomUUID()
    await change(randomUUID(), next).expect(403)
    await change(password, next).expect(204)
    expect(await count()).toBe(1)
    await withBearer(http().post('/v1/logout'), previous).expect(204)
    for (const token of [previous, accessToken]) {
      await withBearer(http().get('/v1/settings/profile'), token).expect(200, { username })
    }
    await withBearer(http().post('/v1/logout'), accessToken).expect(204)
    expect(await count()).toBe(0)
    await app.close()
    const reopened = await createConvertedApp(config)
    onTestFinished(() => reopened.close())
    const restarted = request(reopened.getHttpServer())
    await withBearer(restarted.get('/v1/settings/profile'), previous).expect(200, { username })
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

  it('shares the limited login with password changes from an existing cookie', async () => {
    const { login, change, count } = await migrated()
    for (let i = 0; i < 4; i++) await change(randomUUID(), randomUUID()).expect(403)
    await login(randomUUID()).expect(423)
    await change(password, randomUUID()).expect(423)
    expect(await count()).toBe(0)
  })

  it('closes the temporary session on a mismatched owner or a failed change', async () => {
    const { app, database, change, count } = await migrated()
    const web = app.get(WebProvider)
    const other = { username: 'other', password: randomUUID() }
    await seedUser(database, other)
    const wrong = await web.signIn(other)
    if (!wrong) throw new Error('Expected a second account')
    vi.spyOn(web, 'signIn').mockResolvedValueOnce(wrong)
    await change(password, randomUUID()).expect(403)
    expect(await count()).toBe(0)
    vi.spyOn(web, 'changePassword').mockRejectedValueOnce(new Error('unavailable'))
    await change(password, randomUUID()).expect(500)
    expect(await count()).toBe(0)
    await change(password, randomUUID()).expect(204)
    expect(await count()).toBe(0)
  })
})
