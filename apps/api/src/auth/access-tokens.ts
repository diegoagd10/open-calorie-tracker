import { Injectable } from '@nestjs/common'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  API_ACCESS_TOKEN_TTL_SECONDS,
} from '@open-calorie-tracker/shared'
import { SignJWT, errors, jwtVerify } from 'jose'
import { randomUUID } from 'node:crypto'
import { AppConfig } from '../config/config.js'
import { inLegacyWindow } from './web/legacy.js'
import { actorFromClaims, type RestActor } from './policy/actors.js'

@Injectable()
export class AccessTokens {
  constructor(private readonly config: AppConfig) {}

  async verifyAccessToken(token: string, cutoff?: number): Promise<RestActor | null> {
    const { secret, issuer, audience } = this.config.jwt
    try {
      const { payload } = await jwtVerify(token, secret, {
        issuer,
        audience,
        algorithms: ['HS256'],
        requiredClaims: ['exp', 'sub'],
      })
      const actor = actorFromClaims(payload)
      if (actor?.kind === 'web' && cutoff !== undefined && !inLegacyWindow(payload, cutoff))
        return null
      return actor
    } catch (error) {
      if (error instanceof errors.JOSEError) return null
      throw error
    }
  }

  issueAccessToken(actor: RestActor): Promise<string> {
    const { secret, issuer, audience } = this.config.jwt
    const issuedAt = Math.floor(Date.now() / 1000)
    const ttl = actor.kind === 'web' ? ACCESS_TOKEN_TTL_SECONDS : API_ACCESS_TOKEN_TTL_SECONDS
    const claims = actor.kind === 'web' ? {} : { scope: actor.scopes.join(' ') }

    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(String(actor.userId))
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + ttl)
      .sign(secret)
  }
}
