import { createBridgeApp } from './bridge-app.js'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { expect, it, onTestFinished } from 'vite-plus/test'
import { AuthService } from '../src/auth/auth.service.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { withBearer } from './app.js'
import { convertedWeb } from './converted-web.js'

const manual = async () => {
  const app = await createBridgeApp()
  onTestFinished(() => app.close())
  return app
}

it.each([
  { provider: 'manual', start: manual },
  { provider: 'Better Auth', start: async () => (await convertedWeb()).app },
])(
  '$provider accepts one concurrent change per current password and preserves both sessions',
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
