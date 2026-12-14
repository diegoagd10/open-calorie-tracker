import { expect, it, vi } from 'vite-plus/test'
import { startSession } from '../src/lib/session'

const { setCookie } = vi.hoisted(() => ({ setCookie: vi.fn() }))

vi.mock('next/headers', () => ({ cookies: async () => ({ set: setCookie }) }))

it('stores the opaque session returned by the API for at most 30 days', async () => {
  const opaque = 'oct_web_synthetic-marker'

  await startSession(opaque)

  expect(setCookie).toHaveBeenCalledExactlyOnceWith('access_token', opaque, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  })
})
