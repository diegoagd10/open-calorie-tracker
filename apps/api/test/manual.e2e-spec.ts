import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { Database } from '../src/db/database.js'
import { users } from '../src/db/schema.js'
import { type TestApp, createTestApp, signAccessToken } from './app.js'

describe('manual web sessions (e2e)', () => {
  let app: TestApp
  let web: WebProvider
  const login = { username: 'Ana', password: randomUUID() }
  const registration = { ...login, confirmPassword: login.password }

  beforeEach(async () => {
    app = await createTestApp()
    web = app.get(WebProvider)
  })

  afterEach(async () => {
    await app.close()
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
