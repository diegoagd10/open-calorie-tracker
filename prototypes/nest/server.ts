import { mcp, requireMcpAuth } from '@better-auth/mcp'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { betterAuth } from 'better-auth'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { toNodeHandler } from 'better-auth/node'
import { jwt } from 'better-auth/plugins'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { createApp } from '../../apps/api/dist/app.js'
import { AuthService } from '../../apps/api/dist/auth/auth.service.js'
import { UsersService } from '../../apps/api/dist/users/users.service.js'
import { McpService } from '../../apps/api/dist/mcp/mcp.service.js'
import { API_KEY_PREFIX } from '../../apps/api/dist/settings/api-keys/api-keys.service.js'
import { page } from './page.ts'

export const origin = 'http://127.0.0.1:5320'
export const resource = origin + '/v1/mcp'
export const callback = origin + '/callback'
const read = 'daily-log:read'
export const scope = read + ' offline_access'
const secret = () => randomBytes(32).toString('hex')

export async function launch() {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: process.env['OCT_PROBE_DB'] ? 'file:' + process.env['OCT_PROBE_DB'] : ':memory:',
    JWT_SECRET: secret(),
    JWT_ISSUER: 'oct-api',
    JWT_AUDIENCE: 'oct-web',
    API_KEY_SECRET: secret(),
    OPEN_FOOD_FACTS_USER_AGENT: 'OpenCalorieTracker/prototype',
  })
  const app = await createApp()
  const oct = app.get(AuthService)
  const tools = app.get(McpService)
  const username = 'ana'
  if (process.env['DATABASE_URL'] === ':memory:') {
    const password = 'correct-horse-battery-staple'
    await oct.register({ username, password, confirmPassword: password })
  }
  const owner = await app.get(UsersService).findByUsername(username)
  if (!owner) throw new Error('Use a verification database with the seed user.')
  const email = owner.id + '@oct.invalid'
  const registration = secret()
  const auth = betterAuth({
    baseURL: origin,
    secret: secret(),
    disabledPaths: ['/token'],
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource,
        allowDynamicClientRegistration: true,
        validateInitialAccessToken: ({ initialAccessToken }) =>
          initialAccessToken === registration ? {} : false,
        loginPage: '/login',
        consentPage: '/consent',
        scopes: [read, 'offline_access'],
        refreshTokenReuseInterval: 0,
      }),
      {
        id: 'oct',
        endpoints: {
          signInOct: createAuthEndpoint(
            '/sign-in/oct',
            {
              method: 'POST',
              body: z.object({ accessToken: z.string(), oauth_query: z.string().min(1) }),
            },
            async (ctx) => {
              const subject = await oct.verifyAccessToken(ctx.body.accessToken)
              if (subject?.userId !== owner.id || subject.scopes !== undefined)
                throw new APIError('UNAUTHORIZED')
              const adapter = ctx.context.internalAdapter
              const user = (await adapter.findUserByEmail(email))?.user
              if (!user) throw new APIError('UNAUTHORIZED')
              const session = await adapter.createSession(user.id)
              await setSessionCookie(ctx, { user, session })
              return ctx.json({ ok: true })
            },
          ),
        },
      },
    ],
  })
  const { internalAdapter } = await auth.$context
  const user = await internalAdapter.createUser(
    { name: username, email, emailVerified: false },
    { method: 'admin' },
  )
  const client = await auth.api.registerOAuthClient({
    headers: new Headers({ Authorization: 'Bearer ' + registration }),
    body: {
      client_name: 'Daily Log Reader',
      application_type: 'native',
      redirect_uris: [callback],
      grant_types: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_method: 'none',
      resources: [resource],
      scope,
    },
  })
  const protect = requireMcpAuth(
    auth,
    async (request, claims) => {
      if (claims.sub !== user.id || claims['azp'] !== client.client_id)
        return new Response(null, { status: 403 })
      const server = tools.serverFor({ userId: owner.id, scopes: [read] })
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true })
      await server.connect(transport)
      try {
        return await transport.handleRequest(request)
      } finally {
        await server.close()
      }
    },
    { resource, requiredScopes: [read] },
  )
  const http = app.getHttpAdapter().getInstance()
  const authorize = toNodeHandler(auth)
  const handle = toNodeHandler(protect)
  http.get(['/login', '/consent', '/callback'], (req, res) => {
    res.set('Content-Security-Policy', "frame-ancestors 'none'").send(page(req.path))
  })
  http.all(
    [
      '/.well-known/*path',
      '/api/auth/sign-in/oct',
      '/api/auth/oauth2/authorize',
      '/api/auth/oauth2/token',
      '/api/auth/oauth2/consent',
      '/api/auth/jwks',
    ],
    authorize,
  )
  http.post('/v1/mcp', async (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1]
    if (token?.startsWith(API_KEY_PREFIX) || (token && (await oct.verifyAccessToken(token))))
      return next()
    await handle(req, res)
  })
  await app.listen(5320, '127.0.0.1')
  return { close: () => app.close(), clientId: client.client_id }
}
