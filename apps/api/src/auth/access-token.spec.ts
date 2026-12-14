import { Test } from '@nestjs/testing'
import { SignJWT } from 'jose'
import { describe, expect, it } from 'vite-plus/test'
import { TEST_ENV } from '../../test/app.js'
import { AppConfig } from '../config/config.js'
import { UsersService } from '../users/users.service.js'
import { AuthService } from './auth.service.js'

const config = AppConfig.fromEnv(TEST_ENV)
const { issuer, audience, secret } = config.jwt
const auth = (
  await Test.createTestingModule({
    providers: [
      AuthService,
      { provide: AppConfig, useValue: config },
      { provide: UsersService, useValue: {} },
    ],
  }).compile()
).get(AuthService)

const signed = (claims: Record<string, unknown>, alg = 'HS256', key = secret) =>
  new SignJWT({
    iss: issuer,
    aud: audience,
    sub: '7',
    exp: Math.floor(Date.now() / 1000) + 600,
    ...claims,
  })
    .setProtectedHeader({ alg })
    .sign(key)

describe('access token verification', () => {
  it('accepts the web session without a scope claim', async () => {
    expect(await auth.verifyAccessToken(await signed({}))).toEqual({ kind: 'web', userId: 7 })
  })

  it('keeps only the granted scopes on an API key actor', async () => {
    const token = await signed({ scope: 'food-entries:read water-entries:read' })
    expect(await auth.verifyAccessToken(token)).toEqual({
      kind: 'api-key',
      userId: 7,
      scopes: ['food-entries:read', 'water-entries:read'],
    })
  })

  it.each([
    ['an absent subject', { sub: undefined }],
    ['a non-string subject', { sub: 7 }],
    ['zero', { sub: '0' }],
    ['a negative id', { sub: '-7' }],
    ['a fractional id', { sub: '7.1' }],
    ['an id with a leading zero', { sub: '07' }],
    ['a nondecimal id', { sub: '0x7' }],
    ['an unsafe integer', { sub: '9007199254740992' }],
    ['an absent expiry', { exp: undefined }],
    ['an expired token', { exp: 1 }],
    ['another issuer', { iss: 'other' }],
    ['another audience', { aud: 'other' }],
    ['a null scope', { scope: null }],
    ['a numeric scope', { scope: 1 }],
    ['an array of scopes', { scope: ['water-entries:read'] }],
    ['an empty scope', { scope: '' }],
    ['an unknown scope', { scope: 'water-entries:read unknown' }],
    ['an empty permission', { scope: 'water-entries:read  food-entries:read' }],
  ] as const)('rejects %s', async (_case, claims) => {
    expect(await auth.verifyAccessToken(await signed(claims))).toBeNull()
  })

  it('rejects a token signed by another key', async () => {
    expect(await auth.verifyAccessToken(await signed({}, 'HS256', new Uint8Array(32)))).toBeNull()
  })

  it('rejects a different algorithm even with the right key', async () => {
    expect(await auth.verifyAccessToken(await signed({}, 'HS512'))).toBeNull()
  })
})
