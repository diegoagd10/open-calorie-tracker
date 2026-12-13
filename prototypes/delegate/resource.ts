import type * as App from '../../apps/api/src/app.js'
import type * as Users from '../../apps/api/src/users/users.service.js'
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose'
import type * as Auth from '../../apps/api/src/auth/auth.service.js'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { issuer, read, resource } from './issuer.ts'

const metadata = '/.well-known/oauth-protected-resource/v1/mcp'
const keys = createRemoteJWKSet(new URL('/api/auth/jwks', issuer))
const audience = 'oct-local'
const internalIssuer = 'oct-test'

export async function openTracker(path: string, jwtSecret: string, apiKeySecret: string) {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: 'file:' + path,
    JWT_SECRET: jwtSecret,
    JWT_ISSUER: internalIssuer,
    JWT_AUDIENCE: audience,
    API_KEY_SECRET: apiKeySecret,
    OPEN_FOOD_FACTS_USER_AGENT: 'OpenCalorieTracker/oauth-probe',
  })
  const { createApp } = (await import(
    new URL('../../apps/api/dist/app.js', import.meta.url).href
  )) as typeof App
  const { UsersService } = (await import(
    new URL('../../apps/api/dist/users/users.service.js', import.meta.url).href
  )) as typeof Users
  const { AuthService } = (await import(
    new URL('../../apps/api/dist/auth/auth.service.js', import.meta.url).href
  )) as typeof Auth
  const app = await createApp()
  const users = app.get(UsersService)
  const auth = app.get(AuthService)
  const identify = async (username: string, password: string) => {
    if (!(await users.hasAny())) await users.register({ username, password })
    await auth.login({ username, password }, '127.0.0.1')
    const user = await users.findByUsername(username)
    if (!user) throw new Error('Missing tracker owner')
    return { userId: user.id, username: user.username }
  }
  const listen = async ({
    subject,
    clientId,
    userId,
  }: {
    subject: string
    clientId: string
    userId: number
  }) => {
    app.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      if (req.url === metadata) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({ resource, authorization_servers: [issuer], scopes_supported: [read] }),
        )
        return
      }
      if (req.url !== '/v1/mcp' || req.method !== 'POST') return next()
      const bearer = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1]
      if (bearer?.startsWith('oct_live_')) return next()
      const token =
        bearer &&
        (await jwtVerify(bearer, keys, {
          issuer,
          audience: resource,
          subject,
          typ: 'at+jwt',
          algorithms: ['EdDSA'],
          requiredClaims: ['exp'],
        }).catch(() => undefined))
      if (!token && bearer && (await auth.verifyAccessToken(bearer))) return next()
      if (!token || token.payload['azp'] !== clientId || token.payload['cnf']) {
        res
          .writeHead(401, {
            'WWW-Authenticate': `Bearer resource_metadata="${new URL(metadata, resource)}", scope="${read}"`,
          })
          .end()
        return
      }
      const scope = token.payload['scope']
      if (typeof scope !== 'string' || !scope.split(' ').includes(read)) {
        res
          .writeHead(403, {
            'WWW-Authenticate': `Bearer error="insufficient_scope", scope="${read}"`,
          })
          .end()
        return
      }
      const local = await new SignJWT({ scope: read })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(String(userId))
        .setIssuer(internalIssuer)
        .setAudience(audience)
        .setExpirationTime('5s')
        .sign(new TextEncoder().encode(jwtSecret))
      req.headers.authorization = `Bearer ${local}`
      next()
    })
    await app.listen(5331, '127.0.0.1')
  }
  return { identify, listen }
}
