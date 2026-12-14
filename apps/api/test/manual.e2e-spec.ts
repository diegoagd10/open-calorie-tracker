import { jwtVerify } from 'jose'
import { createBridgeApp } from './bridge-app.js'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { Database } from '../src/db/database.js'
import { users } from '../src/db/schema.js'
import { TEST_ENV, type TestApp, signAccessToken } from './app.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const secretKey = new TextEncoder().encode(TEST_ENV.JWT_SECRET)

const SEED_USER_ID = '1'

describe('manual web sessions (e2e)', () => {
  let app: TestApp
  let web: WebProvider
  const login = { username: 'Ana', password: randomUUID() }
  const registration = { ...login, confirmPassword: login.password }

  beforeEach(async () => {
    app = await createBridgeApp()
    web = app.get(WebProvider)
  })

  afterEach(async () => {
    await app.close()
  })

  it('issues a signed JWT with the expected header and claims', async () => {
    const issuedAt = Math.floor(Date.now() / 1000)

    const { payload, protectedHeader } = await jwtVerify(
      (await web.signUp(registration)).credential,
      secretKey,
      {
        algorithms: ['HS256'],
      },
    )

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

  it('resolves both issued credentials and preserves stateless logout until expiry', async () => {
    const registered = await web.signUp(registration)
    const signedIn = await web.signIn({ ...login, username: 'ana' })
    if (!signedIn) throw new Error('Login failed')
    expect(signedIn.actor).toEqual(registered.actor)
    for (const session of [registered, signedIn]) {
      expect(await web.resolve(session.credential)).toEqual(session)
      await web.end(session)
      expect(await web.resolve(session.credential)).toEqual(session)
    }
  })

  it('rejects invalid credentials, API actors and a session whose owner is gone', async () => {
    const { credential } = await web.signUp(registration)
    expect(await web.resolve(randomUUID())).toBeNull()
    expect(await web.resolve(await signAccessToken({ scope: 'water-entries:read' }))).toBeNull()
    await app.get(Database).db.delete(users)
    expect(await web.resolve(credential)).toBeNull()
  })
})
