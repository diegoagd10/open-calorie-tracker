import { ACCESS_TOKEN_TTL_SECONDS } from '@open-calorie-tracker/shared'
import type { JWTPayload } from 'jose'
import type { JwtAccess } from '../jwt-access.js'
import { WEB_PREFIX, type WebProvider } from './web-provider.js'

export const inLegacyWindow = ({ iat, exp }: JWTPayload, cutoff: number) => {
  const now = Math.floor(Date.now() / 1000)
  return (
    iat !== undefined &&
    Number.isSafeInteger(iat) &&
    exp !== undefined &&
    Number.isSafeInteger(exp) &&
    iat <= cutoff &&
    iat < exp &&
    exp <= iat + ACCESS_TOKEN_TTL_SECONDS &&
    now < exp &&
    now < cutoff + ACCESS_TOKEN_TTL_SECONDS
  )
}

export const withLegacySessions = (native: WebProvider, jwt: JwtAccess): WebProvider => ({
  signUp: (input) => native.signUp(input),
  signIn: (input) => native.signIn(input),
  changePassword: (session, input) => native.changePassword(session, input),
  async resolve(credential) {
    if (credential.startsWith(WEB_PREFIX)) return native.resolve(credential)
    const access = await jwt.resolve(credential)
    return access?.actor.kind === 'web' ? { ...access, actor: access.actor } : null
  },
  end: (session) =>
    session.legacyUsername === undefined ? native.end(session) : Promise.resolve(),
})
