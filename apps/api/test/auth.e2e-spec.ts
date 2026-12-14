import {
  ACCOUNT_LOCK_DURATION_SECONDS,
  MAX_FAILED_ATTEMPTS,
  PASSWORD_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
} from '@open-calorie-tracker/shared'
import { decodeJwt, jwtVerify } from 'jose'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { TEST_ENV, type TestApp, createTestApp, withBearer } from './app.js'

const USERNAME = 'ana'
const SEED_USER_ID = '1'
const PASSWORD = 'correct-horse-battery-staple'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const secretKey = new TextEncoder().encode(TEST_ENV.JWT_SECRET)

type LoginResponse = { accessToken: string }

describe('POST /v1/login (e2e)', () => {
  let app: TestApp

  beforeEach(async () => {
    app = await createTestApp()
    await seedUser(app.get(Database), { username: USERNAME, password: PASSWORD })
  })

  afterEach(async () => {
    vi.useRealTimers()
    await app.close()
  })

  const login = (body: object, ip = '203.0.113.1') =>
    request(app.getHttpServer()).post('/v1/login').set('X-Forwarded-For', ip).send(body)

  const accessTokenFrom = async (ip?: string) => {
    const response = await login({ username: USERNAME, password: PASSWORD }, ip)
    return (response.body as LoginResponse).accessToken
  }

  describe('credentials', () => {
    it('issues a signed JWT with the expected header and claims', async () => {
      const issuedAt = Math.floor(Date.now() / 1000)

      const { payload, protectedHeader } = await jwtVerify(await accessTokenFrom(), secretKey, {
        algorithms: ['HS256'],
      })

      expect(protectedHeader).toEqual({ alg: 'HS256', typ: 'JWT' })
      const { jti, iat, ...claims } = payload
      expect(claims).toEqual({
        iss: TEST_ENV.JWT_ISSUER,
        aud: TEST_ENV.JWT_AUDIENCE,
        sub: SEED_USER_ID,
        exp: (iat ?? 0) + 30 * 24 * 60 * 60,
      })
      expect(jti).toMatch(UUID_PATTERN)
      expect(iat).toBeCloseTo(issuedAt, -1)
    })

    it('returns just the session token and expires it exactly 30 days after login', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const now = Date.parse('2026-10-26T14:00:00Z')
      vi.setSystemTime(now)
      const response = await login({ username: USERNAME, password: PASSWORD })
      expect(response.status).toBe(200)
      expect(Object.keys(response.body as object)).toEqual(['accessToken'])
      expect('set-cookie' in response.headers).toBe(false)
      const token = (response.body as LoginResponse).accessToken
      const profile = () =>
        withBearer(request(app.getHttpServer()).get('/v1/settings/profile'), token)

      const expiresAt = now + 30 * 24 * 60 * 60 * 1000
      vi.setSystemTime(expiresAt - 1000)
      const last = await profile()
      expect(last.status).toBe(200)
      expect(last.body).toEqual({ username: USERNAME })
      vi.setSystemTime(expiresAt)
      expect((await profile()).status).toBe(401)
    })

    it('issues a unique token id on every login', async () => {
      const first = decodeJwt(await accessTokenFrom())
      const second = decodeJwt(await accessTokenFrom())

      expect(first.jti).not.toBe(second.jti)
    })

    it('rejects a wrong password with 401 and no token', async () => {
      const response = await login({ username: USERNAME, password: 'wrong-password' })

      expect(response.status).toBe(401)
      expect(response.body).not.toHaveProperty('accessToken')
    })

    it('rejects an unknown username with 401 and no token', async () => {
      const response = await login({ username: 'nobody', password: PASSWORD })

      expect(response.status).toBe(401)
      expect(response.body).not.toHaveProperty('accessToken')
    })

    it('does not reveal whether the username exists', async () => {
      const wrongPassword = await login({ username: USERNAME, password: 'wrong-password' })
      const unknownUsername = await login({ username: 'nobody', password: PASSWORD })

      expect(wrongPassword.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid username or password',
      })
      expect(wrongPassword.body).toEqual(unknownUsername.body)
    })

    it.each(['ANA', 'Ana'])('ignores case, logging %s in as the same user', async (username) => {
      const response = await login({ username, password: PASSWORD })

      expect(response.status).toBe(200)
      expect(decodeJwt((response.body as LoginResponse).accessToken).sub).toBe(SEED_USER_ID)
    })
  })

  describe('validation', () => {
    it.each([
      ['missing username', { password: PASSWORD }],
      ['missing password', { username: USERNAME }],
      ['empty username', { username: '', password: PASSWORD }],
      ['empty password', { username: USERNAME, password: '' }],
      [
        `username longer than ${USERNAME_MAX_LENGTH} characters`,
        { username: 'a'.repeat(USERNAME_MAX_LENGTH + 1), password: PASSWORD },
      ],
      [
        `password longer than ${PASSWORD_MAX_LENGTH} characters`,
        { username: USERNAME, password: 'a'.repeat(PASSWORD_MAX_LENGTH + 1) },
      ],
    ])('rejects %s with 400', async (_case, body) => {
      const response = await login(body)

      expect(response.status).toBe(400)
    })

    it.each([
      [
        `a ${USERNAME_MAX_LENGTH}-character username`,
        { username: 'a'.repeat(USERNAME_MAX_LENGTH), password: PASSWORD },
      ],
      [
        `a ${PASSWORD_MAX_LENGTH}-character password`,
        { username: USERNAME, password: 'a'.repeat(PASSWORD_MAX_LENGTH) },
      ],
    ])('accepts %s as valid input', async (_case, body) => {
      const response = await login(body)

      expect(response.status).toBe(401)
    })
  })

  describe('account lockout', () => {
    const failLogin = (ip: string, username = USERNAME) =>
      login({ username, password: 'wrong-password' }, ip)

    const failRepeatedly = async (ip: string, times: number) => {
      for (let attempt = 0; attempt < times; attempt++) await failLogin(ip)
    }

    it(`locks the account with 423 on failed attempt #${MAX_FAILED_ATTEMPTS}`, async () => {
      const ip = '203.0.113.10'

      for (let attempt = 1; attempt < MAX_FAILED_ATTEMPTS; attempt++) {
        expect((await failLogin(ip)).status).toBe(401)
      }

      const locked = await failLogin(ip)
      expect(locked.status).toBe(423)
      expect(locked.body).toEqual({
        statusCode: 423,
        message: 'Account locked after too many failed login attempts',
      })
    })

    it('keeps rejecting the correct password from the locked IP', async () => {
      const ip = '203.0.113.11'
      await failRepeatedly(ip, MAX_FAILED_ATTEMPTS)

      const response = await login({ username: USERNAME, password: PASSWORD }, ip)

      expect(response.status).toBe(423)
      expect(response.body).not.toHaveProperty('accessToken')
    })

    it('still allows the same account to log in from another IP', async () => {
      await failRepeatedly('203.0.113.12', MAX_FAILED_ATTEMPTS)

      const response = await login({ username: USERNAME, password: PASSWORD }, '203.0.113.13')

      expect(response.status).toBe(200)
    })

    it('does not lock other accounts from the same IP', async () => {
      const ip = '203.0.113.14'
      await failRepeatedly(ip, MAX_FAILED_ATTEMPTS)

      const response = await failLogin(ip, 'other')

      expect(response.status).toBe(401)
    })

    it('counts failed attempts across differently cased usernames', async () => {
      const ip = '203.0.113.19'

      for (let attempt = 1; attempt < MAX_FAILED_ATTEMPTS; attempt++) {
        expect((await failLogin(ip, attempt % 2 === 0 ? 'ANA' : 'Ana')).status).toBe(401)
      }

      expect((await failLogin(ip, 'aNa')).status).toBe(423)
    })

    it('resets the failed attempts after a successful login', async () => {
      const ip = '203.0.113.15'
      await failRepeatedly(ip, MAX_FAILED_ATTEMPTS - 1)

      expect((await login({ username: USERNAME, password: PASSWORD }, ip)).status).toBe(200)

      for (let attempt = 1; attempt < MAX_FAILED_ATTEMPTS; attempt++) {
        expect((await failLogin(ip)).status).toBe(401)
      }
    })

    it('checks no more passwords than the limit when logins arrive at the same time', async () => {
      const ip = '203.0.113.20'

      const responses = await Promise.all([
        ...Array.from({ length: 20 }, () => failLogin(ip)),
        login({ username: USERNAME, password: PASSWORD }, ip),
      ])
      const statuses = responses.map(({ status }) => status)

      expect(statuses.filter((status) => status === 401)).toHaveLength(MAX_FAILED_ATTEMPTS - 1)
      expect(statuses).not.toContain(200)
      expect(statuses).toContain(429)
      expect(responses.find(({ status }) => status === 429)?.body).toEqual({
        statusCode: 429,
        message: 'Too many login attempts at once',
      })
      expect((await login({ username: USERNAME, password: PASSWORD }, ip)).status).toBe(423)
    })

    it('accepts logins again after the ones that arrived at the same time succeed', async () => {
      const ip = '203.0.113.21'
      const valid = () => login({ username: USERNAME, password: PASSWORD }, ip)

      const responses = await Promise.all(Array.from({ length: MAX_FAILED_ATTEMPTS }, valid))

      expect(responses.map(({ status }) => status)).toEqual(responses.map(() => 200))
      expect((await valid()).status).toBe(200)
    })

    describe('lock expiry', () => {
      const lockDurationMs = ACCOUNT_LOCK_DURATION_SECONDS * 1000

      const lockAt = async (ip: string) => {
        vi.useFakeTimers({ toFake: ['Date'] })
        const lockedAt = Date.now()
        await failRepeatedly(ip, MAX_FAILED_ATTEMPTS)
        return lockedAt
      }

      it('keeps the account locked until the lock duration has passed', async () => {
        const ip = '203.0.113.16'
        const lockedAt = await lockAt(ip)

        vi.setSystemTime(lockedAt + lockDurationMs - 1000)
        const response = await login({ username: USERNAME, password: PASSWORD }, ip)

        expect(response.status).toBe(423)
      })

      it('unlocks the account once the lock duration has passed', async () => {
        const ip = '203.0.113.17'
        const lockedAt = await lockAt(ip)

        vi.setSystemTime(lockedAt + lockDurationMs)
        const response = await login({ username: USERNAME, password: PASSWORD }, ip)

        expect(response.status).toBe(200)
      })

      it('starts counting failed attempts from zero after the lock expires', async () => {
        const ip = '203.0.113.18'
        const lockedAt = await lockAt(ip)

        vi.setSystemTime(lockedAt + lockDurationMs)

        for (let attempt = 1; attempt < MAX_FAILED_ATTEMPTS; attempt++) {
          expect((await failLogin(ip)).status).toBe(401)
        }
        expect((await failLogin(ip)).status).toBe(423)
      })
    })
  })
})
