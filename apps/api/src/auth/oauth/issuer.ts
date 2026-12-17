import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { mcp } from '@better-auth/mcp'
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider'
import { betterAuth, type BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { createHmac, randomBytes } from 'node:crypto'
import type { IssuerConfig, ReaderCredentials } from '../../config/oauth.js'
import type { Database } from '../../db/database.js'
import { clientDiscovery, clientProfile, matchesClientRequest } from './clients.js'
import { refreshTokenReuseInterval } from './connections/lifecycle.js'
import { issuerScopes } from './metadata.js'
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

const configure = <Plugins extends BetterAuthPlugin[]>(
  database: Database,
  config: IssuerConfig,
  plugins: Plugins,
  transport?: ClientMetadataResourceFetch,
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
        if (
          restricted &&
          !matchesClientRequest(
            config.origin,
            ctx.path,
            ctx.path === '/oauth2/authorize' ? ctx.query : ctx.body,
          )
        ) {
          throw new APIError('BAD_REQUEST', { error: 'invalid_client' })
        }
        return Promise.resolve()
      }),
    },
    plugins: [
      ...plugins,
      mcp({
        resource: config.origin + '/mcp',
        disableJwtPlugin: true,
        refreshTokenReuseInterval,
        accessTokenExpiresIn: 600,
        codeExpiresIn: 300,
        refreshTokenExpiresIn: 2592000,
        storeTokens: { hash: issuerHasher(config) },
        loginPage: '/connect',
        consentPage: '/connect',
        scopes: issuerScopes(config),
        grantTypes: ['authorization_code', 'refresh_token'],
        allowDynamicClientRegistration: false,
        extensions: [{ clientDiscovery: clientDiscovery(transport) }],
        ...bootstrap,
      }),
    ] as const,
  })

export const createIssuer = <Plugins extends BetterAuthPlugin[] = []>(
  database: Database,
  config: IssuerConfig,
  plugins?: Plugins,
  transport?: ClientMetadataResourceFetch,
) => configure(database, config, plugins ?? [], transport)

export type Issuer = ReturnType<typeof createIssuer<[]>>

export const registerReader = async (
  database: Database,
  config: IssuerConfig,
  credentials: ReaderCredentials,
) => {
  const initial = randomBytes(32).toString('base64url')
  const issuer = configure(database, config, [], undefined, bootstrapOptions(initial, credentials))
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

export const ensureGrokBot = async (issuer: Issuer, resource: string) => {
  const profile = clientProfile('grok-bot')
  if (!profile) throw new Error('Grok Bot client is not registered')
  const { adapter } = await issuer.$context
  const clientId = profile.id
  const now = new Date()
  const stored = {
    name: profile.name,
    redirectUris: [profile.redirectUri],
    tokenEndpointAuthMethod: profile.method,
    grantTypes: ['authorization_code', 'refresh_token'],
    responseTypes: ['code'],
    disabled: false,
    requirePKCE: true,
    clientSecret: null,
    clientDiscoveryId: null,
    updatedAt: now,
  }
  const existing = await adapter.findOne({
    model: 'oauthClient',
    where: [{ field: 'clientId', value: clientId }],
  })
  if (existing) {
    await adapter.update({
      model: 'oauthClient',
      where: [{ field: 'clientId', value: clientId }],
      update: stored,
    })
  } else {
    await adapter.create({
      model: 'oauthClient',
      data: { clientId, ...stored, createdAt: now },
    })
  }
  const linked = await adapter.findOne({
    model: 'oauthClientResource',
    where: [
      { field: 'clientId', value: clientId },
      { field: 'resourceId', value: resource },
    ],
  })
  if (linked) return
  await adapter.create({
    model: 'oauthClientResource',
    data: { clientId, resourceId: resource, createdAt: now },
  })
}
