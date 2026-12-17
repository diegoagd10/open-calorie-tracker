import { randomBytes, createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { ApiKeyExpiresIn } from '@open-calorie-tracker/shared'
import { z } from 'zod'
import { AuthService } from '../src/auth/auth.service.js'
import { OAuthAccess } from '../src/auth/oauth/access.js'
import { OAuthConsent } from '../src/auth/oauth/consent/consent.js'
import { createIssuer, registerReader } from '../src/auth/oauth/issuer.js'
import { issuerReader } from '../src/auth/oauth/reader.js'
import { OAuthRuntime } from '../src/auth/oauth/runtime.js'
import { OAuthTokens } from '../src/auth/oauth/tokens.js'
import { userIdSchema } from '../src/auth/policy/actors.js'
import { AppConfig } from '../src/config/config.js'
import type { IssuerConfig } from '../src/config/oauth.js'
import { Database } from '../src/db/database.js'
import { seedUser } from '../src/db/seed.js'
import { type TestApp, TEST_ENV } from './app.js'
import { createConvertedApp } from './converted-web.js'
import { claude, chatgpt, clientFixtures } from './oauth-clients.js'

const opaque = () => randomBytes(32).toString('base64url')
const tokenShape = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string(),
  token_type: z.string(),
  expires_in: z.int(),
})
export const issued = async (response: Response) => {
  if (response.status !== 200 || response.headers.has('set-cookie'))
    throw new Error('Tokens were not issued privately')
  const parsed = tokenShape.safeParse(await response.json())
  if (!parsed.success) throw new Error('Unexpected token response')
  return parsed.data
}

type Client = { client_id: string; redirect_uris: readonly string[] }

export const grantFixture = async (url: string, mode: IssuerConfig['mode'] = 'append') => {
  const profiles = clientFixtures()
  const config = AppConfig.fromEnv({
    ...TEST_ENV,
    DATABASE_URL: url,
    OCT_MCP_OAUTH: mode,
    OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
    OCT_ISSUER_SECRET: opaque(),
    OCT_TOKEN_HASH_KEY: opaque(),
    OCT_READER_ID: 'oct_reader_' + opaque(),
    OCT_READER_SECRET: opaque(),
  })
  const oauth = config.oauth
  if (!oauth) throw new Error('Expected OAuth enabled')
  const credentials = { username: 'Reader', password: opaque() }
  const initial = await Database.connect(url, config.webSecret)
  try {
    await seedUser(initial, credentials)
    await registerReader(initial, oauth, oauth)
  } finally {
    initial.close()
  }
  const owner = { kind: 'web' as const, userId: userIdSchema.parse(1) }
  const resource = oauth.origin + '/mcp'
  const sign = async (form: URLSearchParams, endpoint = 'token') => {
    const result = new URLSearchParams(form)
    if (result.get('client_id') === chatgpt.client_id) {
      result.set('client_assertion_type', 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer')
      result.set(
        'client_assertion',
        await profiles.assertion(oauth.origin + '/api/auth/oauth2/' + endpoint),
      )
    }
    return result
  }

  const configureRuntime = (app: TestApp) => {
    const database = app.get(Database)
    const issuer = createIssuer(database, oauth, [], profiles.fetch)
    const reader = issuerReader(issuer, oauth)
    const runtime = app.get(OAuthRuntime).active
    if (!runtime) throw new Error('Expected a running issuer')
    Object.assign(runtime, { issuer, reader })
    return { database, issuer, reader }
  }
  const open = async () => {
    const app = await createConvertedApp(config)
    const { database, issuer, reader } = configureRuntime(app)
    const auth = app.get(AuthService)
    const consent = new OAuthConsent(database, oauth, auth, profiles.fetch)
    const access = app.get(OAuthAccess)
    const tokens = app.get(OAuthTokens)
    const approve = async (
      client: Client = claude,
      scopes = ['meals:read', 'offline_access'],
      lifetime: ApiKeyExpiresIn = '30d',
    ) => {
      const verifier = opaque()
      const { client_id } = client
      const redirect_uri = client.redirect_uris[0]
      if (!redirect_uri) throw new Error('Missing callback')
      const request = new URLSearchParams({
        client_id,
        redirect_uri,
        resource,
        response_type: 'code',
        state: opaque(),
        scope: scopes.join(' '),
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      })
      const begin = await consent.begin(request)
      if (!('nonce' in begin)) throw new Error('Expected interactive authorization')
      const result = await consent.decide(
        begin.nonce,
        { accept: true, ...credentials, scopes, lifetime },
        '127.0.0.1',
      )
      if (!('redirect' in result)) throw new Error('Expected callback')
      const code = new URL(result.redirect).searchParams.get('code')
      if (!code) throw new Error('Expected authorization code')
      return new URLSearchParams({
        client_id,
        redirect_uri,
        resource,
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
      })
    }

    const exchange = async (form: URLSearchParams) => tokens.exchange(await sign(form))
    const renew = (client: Client, token: string, scope?: string) =>
      exchange(
        new URLSearchParams({
          client_id: client.client_id,
          resource,
          grant_type: 'refresh_token',
          refresh_token: token,
          ...(scope === undefined ? {} : { scope }),
        }),
      )
    const revoke = async (client: Client, token: string) =>
      tokens.revoke(
        await sign(new URLSearchParams({ client_id: client.client_id, token }), 'revoke'),
      )
    const counts = () =>
      database.db.get(sql`SELECT
     (SELECT count(*) FROM issuer_user) AS subjects,
     (SELECT count(*) FROM issuer_session) AS sessions,
     (SELECT count(*) FROM issuer_verification) AS codes,
     (SELECT count(*) FROM issuer_oauth_access_token) AS access,
     (SELECT count(*) FROM issuer_oauth_refresh_token) AS refresh,
     (SELECT count(*) FROM issuer_oauth_consent) AS consent,
     (SELECT count(*) FROM oauth_pending) AS pending,
     (SELECT count(*) FROM oauth_connections WHERE revoked_at IS NULL) AS active`)
    const expireCode = () => database.db.run(sql`UPDATE oauth_pending SET expires_at=0`)
    const endGrace = () =>
      database.db.run(
        sql`UPDATE issuer_oauth_refresh_token SET rotationReplayExpiresAt=1
          WHERE rotationReplayExpiresAt IS NOT NULL`,
      )
    return {
      app,
      database,
      issuer,
      reader,
      consent,
      access,
      tokens,
      owner,
      approve,
      exchange,
      renew,
      revoke,
      counts,
      expireCode,
      endGrace,
    }
  }
  return { open, profiles, config, sign, owner, credentials, configureRuntime }
}
