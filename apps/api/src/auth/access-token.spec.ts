import { SignJWT, decodeJwt } from 'jose'
import { describe, expect, expectTypeOf, it } from 'vite-plus/test'
import { TEST_ENV } from '../../test/app.js'
import { AppConfig } from '../config/config.js'
import { AccessTokens } from './access-tokens.js'
import { actorFromClaims, type ApiKeyActor, userIdSchema } from './policy/actors.js'

const config = AppConfig.fromEnv(TEST_ENV)
const { issuer, audience, secret } = config.jwt
const tokens = new AccessTokens(config)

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
  it('never assigns a web actor to a JWT without a scope', async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = await signed({ iat: now, exp: now + 30 * 24 * 60 * 60 })
    expect(actorFromClaims(decodeJwt(token))).toBeNull()
    expect(await tokens.verifyAccessToken(token)).toBeNull()
  })

  it('requires scope to be part of the signed claims', () => {
    const claims = { sub: '7' }
    Object.setPrototypeOf(claims, { scope: 'food-entries:read' })
    expect(actorFromClaims(claims)).toBeNull()
  })

  it('issues ten-minute API credentials that verify independently of the web cutoff', async () => {
    expectTypeOf<AccessTokens['issueAccessToken']>().parameter(0).toEqualTypeOf<ApiKeyActor>()
    const actor: ApiKeyActor = {
      kind: 'api-key',
      userId: userIdSchema.parse(7),
      scopes: ['water-entries:read'],
    }
    const token = await tokens.issueAccessToken(actor)
    expect(await tokens.verifyAccessToken(token)).toEqual(actor)
    const { exp, iat } = decodeJwt(token)
    expect(exp).toBe(Number(iat) + 600)
  })

  it('keeps only the granted scopes on an API key actor', async () => {
    const token = await signed({ scope: 'food-entries:read water-entries:read' })
    expect(await tokens.verifyAccessToken(token)).toEqual({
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
    expect(
      await tokens.verifyAccessToken(await signed({ scope: 'water-entries:read', ...claims })),
    ).toBeNull()
  })

  it('rejects a token signed by another key', async () => {
    expect(
      await tokens.verifyAccessToken(
        await signed({ scope: 'water-entries:read' }, 'HS256', new Uint8Array(32)),
      ),
    ).toBeNull()
  })

  it('rejects a different algorithm even with the right key', async () => {
    expect(
      await tokens.verifyAccessToken(await signed({ scope: 'water-entries:read' }, 'HS512')),
    ).toBeNull()
  })
})
