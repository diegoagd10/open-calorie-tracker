import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, it, onTestFinished } from 'vite-plus/test'
import { users } from '../src/db/schema.js'
import { AuthService } from '../src/auth/auth.service.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { createTestApp, signAccessToken, withBearer } from './app.js'
import { convertedWeb } from './converted-web.js'

const fresh = async () => {
  const app = await createTestApp()
  onTestFinished(() => app.close())
  return app
}

it.each([
  { storage: 'fresh', start: fresh },
  { storage: 'converted', start: async () => (await convertedWeb()).app },
])(
  '$storage installation accepts one concurrent change per current password and preserves both sessions',
  async ({ start }) => {
    const app = await start()
    const auth = app.get(AuthService)
    const web = app.get(WebProvider)
    const http = () => request(app.getHttpServer())
    const username = 'ana'
    const password = randomUUID()
    const login = (value: string) => http().post('/v1/login').send({ username, password: value })
    const opened = await http()
      .post('/v1/register')
      .send({ username, password, confirmPassword: password })
      .expect(201)
    const session = async ({ accessToken }: { accessToken: string }) => {
      const active = await web.resolve(accessToken)
      if (!active) throw new Error('Session did not resolve')
      return active
    }
    const first = await session(opened.body as { accessToken: string })
    const second = await session(
      (await login(password).expect(200)).body as { accessToken: string },
    )
    expect(first.actor).toEqual(second.actor)
    const change = (next: string) => ({
      currentPassword: password,
      newPassword: next,
      confirmPassword: next,
    })
    const winner = randomUUID()
    const loser = randomUUID()

    const results = await Promise.allSettled([
      auth.changePassword(first, change(winner)),
      auth.changePassword(second, change(loser)),
    ])

    expect(results).toMatchObject([
      { status: 'fulfilled' },
      { status: 'rejected', reason: { status: 403 } },
    ])
    await login(password).expect(401)
    await login(loser).expect(401)
    await login(winner).expect(200)
    for (const { credential } of [first, second]) {
      await withBearer(http().get('/v1/session'), credential).expect(200, {
        state: 'authenticated',
      })
    }
    await withBearer(http().post('/v1/logout'), first.credential).expect(204)
    await withBearer(http().post('/v1/logout'), first.credential).expect(204)
    await withBearer(http().get('/v1/session'), second.credential).expect(200, {
      state: 'authenticated',
    })
  },
)

it('rejects invalid credentials, API actors and a session whose owner is gone', async () => {
  const { web, database } = await convertedWeb()
  const password = randomUUID()
  const { credential } = await web.signUp({ username: 'Ana', password, confirmPassword: password })
  expect(await web.resolve(randomUUID())).toBeNull()
  expect(await web.resolve(await signAccessToken({ scope: 'water-entries:read' }))).toBeNull()
  await database.db.delete(users)
  expect(await web.resolve(credential)).toBeNull()
})
