import { mcp, requireMcpAuth } from '@better-auth/mcp'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { betterAuth } from 'better-auth'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { getMigrations } from 'better-auth/db/migration'
import { setSessionCookie } from 'better-auth/cookies'
import { toNodeHandler } from 'better-auth/node'
import { jwt } from 'better-auth/plugins'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { createApp } from '../../apps/api/dist/app.js'
import { AuthService } from '../../apps/api/dist/auth/auth.service.js'
import { UsersService } from '../../apps/api/dist/users/users.service.js'
import { McpService } from '../../apps/api/dist/mcp/mcp.service.js'
import {
  ApiKeysService,
  API_KEY_PREFIX,
} from '../../apps/api/dist/settings/api-keys/api-keys.service.js'
import { openStore } from './storage.ts'
import { page } from './page.ts'

export const origin = 'http://127.0.0.1:5320'
export const resource = origin + '/v1/mcp'
export const callback = origin + '/callback'
const read = 'daily-log:read'
export const scope = read + ' offline_access'

export async function launch() {
  const redirect = process.env['OCT_CALLBACK'] ?? callback
  if (redirect !== callback) {
    const uri = new URL(redirect)
    if (uri.protocol !== 'https:' || uri.username || uri.password || uri.hash)
      throw new Error('Use an exact HTTPS callback.')
  }
  const store = await openStore(redirect)
  const app = await createApp()
  const oct = app.get(AuthService)
  const tools = app.get(McpService)
  const users = app.get(UsersService)
  if (store.account) await users.register(store.account)
  const owner = z
    .tuple([
      z.object({ id: z.number().int().positive(), username: z.string().regex(/^[a-z0-9]+$/) }),
    ])
    .parse(store.db.prepare('SELECT id,username FROM users').all())[0]
  if (
    process.env['OCT_NEW_USERNAME'] &&
    process.env['OCT_NEW_USERNAME'].toLowerCase() !== owner.username
  )
    throw new Error('Existing database belongs to a different user.')
  await app.get(ApiKeysService).list(owner.id)
  const username = owner.username
  const email = owner.id + '@oct.invalid'
  const registration = randomBytes(32).toString('hex')
  const auth = betterAuth({
    database: store.db,
    baseURL: origin,
    secret: store.secret,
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
              const user = await adapter.findUserById(binding.userId)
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
  const provision = async () => {
    await (await getMigrations(auth.options)).runMigrations()
    const { internalAdapter } = await auth.$context
    const user = await internalAdapter.createUser(
      { name: username, email, emailVerified: false },
      { method: 'admin' },
    )
    const account = await internalAdapter.createAccount({
      userId: user.id,
      providerId: 'oct',
      accountId: String(owner.id),
    })
    const client = await auth.api.registerOAuthClient({
      headers: new Headers({ Authorization: 'Bearer ' + registration }),
      body: {
        client_name: 'Daily Log Reader',
        application_type: redirect === callback ? 'native' : 'web',
        redirect_uris: [redirect],
        grant_types: ['authorization_code', 'refresh_token'],
        token_endpoint_auth_method: 'none',
        resources: [resource],
        scope,
      },
    })
    return store.bind(
      { ownerId: owner.id, username, userId: user.id, clientId: client.client_id },
      account.id,
    )
  }
  const binding = store.binding ?? (await provision())
  const protect = requireMcpAuth(
    auth,
    async (request, claims) => {
      if (claims.sub !== binding.userId || claims['azp'] !== binding.clientId)
        return new Response(null, { status: 403 })
      const server = tools.serverFor({ userId: binding.ownerId, scopes: [read] })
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
    res
      .set('Content-Security-Policy', "frame-ancestors 'none'")
      .send(page(req.path, binding.username))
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
  return {
    close: async () => {
      await app.close()
      store.db.close()
    },
    clientId: binding.clientId,
  }
}

if (import.meta.main) {
  const { clientId } = await launch()
  if (process.send) process.send({ clientId })
  else console.log(JSON.stringify({ clientId, resource }))
}
