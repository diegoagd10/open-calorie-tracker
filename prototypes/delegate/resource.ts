import type * as App from '../../apps/api/src/app.js'
import type * as Users from '../../apps/api/src/users/users.service.js'
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose'
import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { issuer, read, resource } from './issuer.ts'

const metadata = '/.well-known/oauth-protected-resource/v1/mcp'
const keys = createRemoteJWKSet(new URL('/api/auth/jwks', issuer))
const jwtSecret = randomBytes(32).toString('hex')
const audience = 'oct-local'
const internalIssuer = 'oct-test'

export async function startResource(subject: string, clientId: string) {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: process.env['OCT_PROBE_DB'] ?? ':memory:',
    JWT_SECRET: jwtSecret,
    JWT_ISSUER: internalIssuer,
    JWT_AUDIENCE: audience,
    API_KEY_SECRET: randomBytes(32).toString('hex'),
    OPEN_FOOD_FACTS_USER_AGENT: 'OpenCalorieTracker/oauth-probe',
  })
  const { createApp } = (await import(
    new URL('../../apps/api/dist/app.js', import.meta.url).href
  )) as typeof App
  const { UsersService } = (await import(
    new URL('../../apps/api/dist/users/users.service.js', import.meta.url).href
  )) as typeof Users
  const app = await createApp()
  const users = app.get(UsersService)
  const user = await users.findByUsername('ana')
  if (!user && process.env['OCT_PROBE_DB']) throw new Error('Expected an OCT fixture with ana')
  const userId =
    user?.id ??
    (await users.register({ username: 'ana', password: randomBytes(32).toString('hex') }))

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
    if (!token && bearer) {
      const local = await jwtVerify(bearer, new TextEncoder().encode(jwtSecret), {
        issuer: internalIssuer,
        audience,
        algorithms: ['HS256'],
      }).catch(() => undefined)
      if (local) return next()
    }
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
  return app
}
