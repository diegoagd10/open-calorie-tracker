import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import request from 'supertest'
import { describe, expect, it } from 'vite-plus/test'
import { webSchema } from '../src/auth/web/better-auth/schema.js'
import { convertedWeb } from './converted-web.js'

const internalError = { statusCode: 500, message: 'Internal Server Error' }
const password = randomUUID()
const owner = { username: 'Ana', password, confirmPassword: password }

const fixture = async () => {
  const { app, database } = await convertedWeb()
  const http = request(app.getHttpServer())
  const register = (body = owner) => http.post('/v1/register').send(body)
  const login = (username: string, pass = password, ip = '192.0.2.6') =>
    http.post('/v1/login').set('X-Forwarded-For', ip).send({ username, password: pass })
  const counts = async () =>
    Promise.all(
      [webSchema.user, webSchema.account, webSchema.session].map((table) =>
        database.db.$count(table),
      ),
    )
  return { http, register, login, counts, db: database.db }
}

const expectCredential = (response: request.Response) => {
  expect(Object.keys(response.body as object)).toEqual(['accessToken'])
  expect((response.body as { accessToken: string }).accessToken.startsWith('oct_web_')).toBe(true)
  expect(response.headers['set-cookie']).toBeUndefined()
}

describe('web credentials on the isolated converted schema (e2e)', () => {
  it.each(['A', 'Z'.repeat(32)])(
    'registers %s and signs in with different casing',
    async (username) => {
      const { http, register, login, db } = await fixture()
      await http.get('/v1/setup').expect(200, { needsSetup: true })
      expectCredential(await register({ ...owner, username }).expect(201))
      await http.get('/v1/setup').expect(200, { needsSetup: false })
      expectCredential(await login(username.toLowerCase()).expect(200))
      const [user] = await db.select().from(webSchema.user)
      const [account] = await db.select().from(webSchema.account)
      expect(user).toMatchObject({
        id: 1,
        username: username.toLowerCase(),
        email: 'owner@oct.invalid',
        emailVerified: false,
      })
      expect(account?.providerId).toBe('credential')
      expect(account?.accountId).toBe('1')
      expect(account?.userId).toBe(1)
      expect(account?.password?.startsWith('$argon2id$v=19$m=19456,t=2,p=1$')).toBe(true)
      expect(account?.password?.split('$').at(-1)?.length).toBe(43)
    },
  )

  it('allows one registration, even when the first response is lost', async () => {
    const { http, register, login, counts } = await fixture()
    const results = await Promise.all([register(), register()])
    expect(results.map((result) => result.status).sort((a, b) => a - b)).toEqual([201, 409])
    expect(await counts()).toEqual([1, 1, 1])
    await http.get('/v1/setup').expect(200, { needsSetup: false })
    await register({ ...owner, username: 'Another' }).expect(409)
    expectCredential(await login('ANA').expect(200))
  })

  it('rolls back a failed account write and releases the signup reservation', async () => {
    const { register, counts, db } = await fixture()
    await db.run(
      sql`CREATE TRIGGER abort_account BEFORE INSERT ON ba_account BEGIN SELECT RAISE(ABORT,'write_failure'); END`,
    )
    await register().expect(500, internalError)
    expect(await counts()).toEqual([0, 0, 0])
    await db.run(sql`DROP TRIGGER abort_account`)
    await register().expect(201)
    expect(await counts()).toEqual([1, 1, 1])
  })

  it('hides SQL and credential details when creating a session fails', async () => {
    const { register, login, counts, db } = await fixture()
    await register().expect(201)
    await db.run(
      sql`CREATE TRIGGER abort_session BEFORE INSERT ON ba_session BEGIN SELECT RAISE(ABORT,'private_session_failure'); END`,
    )
    await login(owner.username).expect(500, internalError)
    expect(await counts()).toEqual([1, 1, 1])
    await db.run(sql`DROP TRIGGER abort_session`)
    await login(owner.username).expect(200)
  })

  it('keeps the registration rules, uniform rejection and private SDK routes', async () => {
    const { http, register, login, counts } = await fixture()
    await register({ ...owner, username: '?' }).expect(400)
    await register({ ...owner, confirmPassword: randomUUID() }).expect(400)
    expect(await counts()).toEqual([0, 0, 0])
    await register().expect(201)
    const wrong = await login(owner.username, randomUUID()).expect(401)
    for (const name of ['?', 'missing']) {
      const rejected = await login(name).expect(401)
      expect(rejected.body).toEqual(wrong.body)
    }
    expect(wrong.text.includes('@oct.invalid')).toBe(false)
    for (const path of ['sign-in/email', 'sign-up/email', 'request-password-reset']) {
      await http.post(`/api/auth/${path}`).send({}).expect(404)
    }
  })

  it('shares the login lock across casing but keeps another IP independent', async () => {
    const { login, register } = await fixture()
    await register().expect(201)
    for (let i = 0; i < 5; i++) {
      await login(i % 2 ? 'aNa' : 'ana', randomUUID()).expect(i < 4 ? 401 : 423)
    }
    await login('ANA').expect(423)
    await login('ANA', password, '192.0.2.7').expect(200)
  })
})
