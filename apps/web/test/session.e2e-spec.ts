import { webEnvironment } from './fixtures'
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

it('keeps inherited API-only credentials out of the Next build and server', () => {
  const env = {
    NODE_ENV: 'test' as const,
    API_URL: 'https://oct.invalid',
    OCT_ISSUER_SECRET: 'hidden',
    OCT_TOKEN_HASH_KEY: 'hidden',
    OCT_READER_ID: 'hidden',
    OCT_READER_SECRET: 'hidden',
    OCT_READER_FILE: 'hidden',
    OCT_WEB_SECRET: 'hidden',
    JWT_SECRET: 'hidden',
    JWT_ISSUER: 'hidden',
    JWT_AUDIENCE: 'hidden',
    API_KEY_SECRET: 'hidden',
  }
  expect(webEnvironment(env)).toEqual({ NODE_ENV: 'test', API_URL: env.API_URL })
})
