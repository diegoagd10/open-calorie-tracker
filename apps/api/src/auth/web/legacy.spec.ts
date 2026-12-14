import { SignJWT } from 'jose'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { TEST_ENV } from '../../../test/app.js'
import { AppConfig } from '../../config/config.js'
import { AccessTokens } from '../access-tokens.js'

const config = AppConfig.fromEnv(TEST_ENV)
const tokens = new AccessTokens(config)
const { secret, issuer, audience } = config.jwt
const cutoff = 1_800_000_000
const month = 30 * 24 * 60 * 60
const sign = (claims: Record<string, unknown>) =>
  new SignJWT({ sub: '1', iss: issuer, aud: audience, ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .sign(secret)

describe('JWT web compatibility after conversion', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime((cutoff + 2) * 1000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('honors a valid pre-conversion expiry and the exact final second', async () => {
    const token = await sign({ iat: cutoff, exp: cutoff + month })
    vi.setSystemTime((cutoff + month - 1) * 1000)
    expect(await tokens.verifyAccessToken(token, cutoff)).toEqual({ kind: 'web', userId: 1 })
    vi.setSystemTime((cutoff + month) * 1000)
    expect(await tokens.verifyAccessToken(token, cutoff)).toBeNull()
  })

  it.each([
    ['an absent issue date', { exp: cutoff + 120 }],
    ['an absent expiry', { iat: cutoff }],
    ['a fractional issue date', { iat: cutoff - 0.5, exp: cutoff + 120 }],
    ['a fractional expiry', { iat: cutoff, exp: cutoff + 120.5 }],
    ['an issue date after conversion', { iat: cutoff + 1, exp: cutoff + 120 }],
    ['an extended lifetime', { iat: cutoff - 1, exp: cutoff + month }],
    ['a non-positive lifetime', { iat: cutoff - 1, exp: cutoff - 1 }],
    ['a token that expired before the window ends', { iat: cutoff - 1, exp: cutoff + 2 }],
    ['invalid scopes', { iat: cutoff, exp: cutoff + 120, scope: null }],
  ] as const)('rejects %s', async (_case, claims) => {
    expect(await tokens.verifyAccessToken(await sign(claims), cutoff)).toBeNull()
  })

  it('keeps the independent API token lifetime beyond the web window', async () => {
    const now = cutoff + month + 10
    vi.setSystemTime(now * 1000)
    const token = await sign({ iat: now, exp: now + 600, scope: 'water-entries:read' })
    expect(await tokens.verifyAccessToken(token, cutoff)).toEqual({
      kind: 'api-key',
      userId: 1,
      scopes: ['water-entries:read'],
    })
  })
})
