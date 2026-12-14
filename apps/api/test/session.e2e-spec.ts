import { sql } from 'drizzle-orm'
import { convertedWeb } from './converted-web.js'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { seedApiKey, seedUser } from '../src/db/seed.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import {
  INVALID_TOKENS,
  TEST_ENV,
  type TestApp,
  accessTokenFor,
  createTestApp,
  withBearer,
} from './app.js'

const account = { username: 'ana', password: 'correct-horse-battery-staple' }

describe.each(['fresh', 'converted'])(
  'Web session discovery and logout with %s (e2e)',
  (schema) => {
    let app: TestApp

    beforeEach(async () => {
      app = schema === 'fresh' ? await createTestApp() : (await convertedWeb()).app
    })

    afterEach(async () => {
      try {
        expect(await app.get(Database).db.get(sql`SELECT count(*) AS n FROM ba_session`)).toEqual({
          n: 0,
        })
      } finally {
        if (schema === 'fresh') await app.close()
      }
    })

    const http = () => request(app.getHttpServer())
    const session = (token: string | null = null) =>
      withBearer(http().get('/v1/session'), token)
        .expect(200)
        .expect('Cache-Control', /no-store/)
    const logout = (token: string | null = null) => withBearer(http().post('/v1/logout'), token)

    it('reports setup, anonymous and authenticated without returning account or credential data', async () => {
      expect((await session()).body).toEqual({ state: 'setup' })
      const registration = await http()
        .post('/v1/register')
        .send({ ...account, confirmPassword: account.password })
        .expect(201)
      expect((await session()).body).toEqual({ state: 'anonymous' })
      const current = await session((registration.body as { accessToken: string }).accessToken)
      expect(current.body).toEqual({ state: 'authenticated' })
      expect(current.headers['set-cookie']).toBeUndefined()
      expect((await http().get('/v1/setup')).body).toEqual({ needsSetup: false })
      await logout((registration.body as { accessToken: string }).accessToken).expect(204)
    })

    it('keeps API keys and exchanged JWTs out of web sessions', async () => {
      const database = app.get(Database)
      await seedUser(database, account)
      const { key } = await seedApiKey(
        database,
        { username: account.username, name: 'Calendar', expiresIn: 'never' },
        TEST_ENV.API_KEY_SECRET,
      )
      const exchange = await http().post('/v1/token').send({ apiKey: key }).expect(200)
      const jwt = (exchange.body as { accessToken: string }).accessToken
      for (const token of [key, jwt]) {
        expect((await session(token)).body).toEqual({ state: 'anonymous' })
        await logout(token).expect(204)
      }
      await withBearer(http().get('/v1/serving-sizes'), jwt).expect(200)
    })

    it.each(INVALID_TOKENS)('stays anonymous with %s', async (_case, issue) => {
      await seedUser(app.get(Database), account)
      const token = await issue()
      expect((await session(token)).body).toEqual({ state: 'anonymous' })
      await logout(token).expect(204)
    })

    it('does not select a credential from duplicate authorization fields', async () => {
      await seedUser(app.get(Database), account)
      const token = await accessTokenFor(app, account.username, account.password)
      const headers = { Authorization: [`Bearer ${token}`, 'Bearer stale'] }
      await http().get('/v1/session').set(headers).expect(401)
      await http().post('/v1/logout').set(headers).expect(401)
      await logout(token).expect(204)
    })

    it('closes the current session repeatedly without setting cookies or touching a second session', async () => {
      await seedUser(app.get(Database), account)
      const login = () => accessTokenFor(app, account.username, account.password)
      const owner = await login()
      const other = await login()
      for (const token of [owner, owner, null]) {
        const response = await logout(token)
          .expect(204)
          .expect('Cache-Control', /no-store/)
        expect(response.headers['set-cookie']).toBeUndefined()
        expect(response.text).toBe('')
      }
      expect((await session(other)).body).toEqual({ state: 'authenticated' })
      await withBearer(http().get('/v1/settings/profile'), other).expect(200, { username: 'ana' })
      await logout(other).expect(204)
    })

    it('does not report a provider outage as an anonymous session or a successful logout', async () => {
      const provider = app.get(WebProvider)
      vi.spyOn(provider, 'resolve').mockRejectedValue(new Error('provider offline'))
      await withBearer(http().get('/v1/session'), 'unavailable').expect(500)
      await logout('unavailable').expect(500)
    })
  },
)
