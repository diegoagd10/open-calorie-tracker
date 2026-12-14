import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { mcp } from '@better-auth/mcp'
import { betterAuth, type BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { createHmac, randomBytes } from 'node:crypto'
import type { IssuerConfig, ReaderCredentials } from '../../config/oauth.js'
import type { Database } from '../../db/database.js'
import { issuerSchema } from './schema.js'

export const issuerHasher =
  ({ tokenHashKey }: IssuerConfig) =>
  (token: string, type: string) =>
    createHmac('sha256', tokenHashKey).update(type).update('\0').update(token).digest('base64url')

const bootstrapOptions = (initial: string, credentials: ReaderCredentials) => {
  let available = true
  return {
    allowDynamicClientRegistration: true,
    clientRegistrationDefaultScopes: ['meals:read'],
    validateInitialAccessToken: ({ initialAccessToken }: { initialAccessToken: string }) => {
      if (!available || initialAccessToken !== initial) return false
      available = false
      return {}
    },
    generateClientId: () => credentials.readerId,
    generateClientSecret: () => credentials.readerSecret,
  }
}

const namesReader = (input: unknown) =>
  typeof input === 'object' &&
  input !== null &&
  'client_id' in input &&
  typeof input.client_id === 'string' &&
  input.client_id.startsWith('oct_reader_')

const configure = <Plugins extends BetterAuthPlugin[]>(
  database: Database,
  config: IssuerConfig,
  plugins: Plugins,
  bootstrap?: ReturnType<typeof bootstrapOptions>,
) =>
  betterAuth({
    baseURL: config.origin,
    secret: config.issuerSecret,
    logger: { disabled: true },
    database: drizzleAdapter(database.db, {
      provider: 'sqlite',
      schema: issuerSchema,
      transaction: true,
    }),
    session: { expiresIn: 300, disableSessionRefresh: true, cookieCache: { enabled: false } },
    hooks: {
      before: createAuthMiddleware((ctx) => {
        const restricted =
          ctx.path === '/oauth2/authorize' ||
          ctx.path === '/oauth2/token' ||
          ctx.path === '/oauth2/revoke'
        if (restricted && (namesReader(ctx.query) || namesReader(ctx.body))) {
          throw new APIError('BAD_REQUEST', { error: 'unauthorized_client' })
        }
        return Promise.resolve()
      }),
    },
    plugins: [
      ...plugins,
      mcp({
        resource: config.origin + '/mcp',
        disableJwtPlugin: true,
        refreshTokenReuseInterval: 0,
        accessTokenExpiresIn: 600,
        codeExpiresIn: 300,
        refreshTokenExpiresIn: 2592000,
        storeTokens: { hash: issuerHasher(config) },
        loginPage: '/connect',
        consentPage: '/connect',
        scopes:
          config.mode === 'append'
            ? ['meals:read', 'meals:append', 'offline_access']
            : ['meals:read', 'offline_access'],
        grantTypes: ['authorization_code', 'refresh_token'],
        allowDynamicClientRegistration: false,
        ...bootstrap,
      }),
    ] as const,
  })

export const createIssuer = <Plugins extends BetterAuthPlugin[] = []>(
  database: Database,
  config: IssuerConfig,
  plugins?: Plugins,
) => configure(database, config, plugins ?? [])

export type Issuer = ReturnType<typeof createIssuer<[]>>

export const registerReader = async (
  database: Database,
  config: IssuerConfig,
  credentials: ReaderCredentials,
) => {
  const initial = randomBytes(32).toString('base64url')
  const issuer = configure(database, config, [], bootstrapOptions(initial, credentials))
  const result = await issuer.api.registerOAuthClient({
    headers: new Headers({ Authorization: 'Bearer ' + initial }),
    body: {
      client_name: 'OCT internal reader',
      application_type: 'web',
      redirect_uris: ['https://oct.invalid/reader'],
      token_endpoint_auth_method: 'client_secret_post',
      grant_types: ['authorization_code'],
      scope: 'meals:read',
    },
  })
  if (
    result.client_id !== credentials.readerId ||
    result.client_secret !== credentials.readerSecret
  )
    throw new Error('Unexpected reader credentials')
}
