import { mountDelegatedMcp } from '../src/mcp/delegated-http.js'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { ApiKeyExpiresIn } from '@open-calorie-tracker/shared'
import { Test } from '@nestjs/testing'
import { createHash, randomBytes } from 'node:crypto'
import request from 'supertest'
import { AppModule } from '../src/app.module.js'
import { mountOAuthHttp } from '../src/auth/oauth/http/router.js'
import { AppConfig } from '../src/config/config.js'
import type { IssuerConfig } from '../src/config/oauth.js'
import { grantFixture, issued } from './oauth-grant.js'
import { claude } from './oauth-clients.js'

const key = () => randomBytes(32).toString('base64url')
type Client = { client_id: string; redirect_uris: readonly [string, ...string[]] }
const invalid = (): never => {
  throw new Error('Unexpected OAuth response')
}
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
}
const callbackUrl = (html: string) => {
  const refresh = /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(html)?.[1]
  const link = /<a href="([^"]*)">/.exec(html)?.[1]
  if (!refresh || refresh !== link) return invalid()
  return new URL(
    refresh.replaceAll(/&(?:amp|lt|gt|quot|#39);/g, (entity) => {
      const text = ENTITIES[entity.slice(1, -1)]
      if (!text) return invalid()
      return text
    }),
  )
}

export const oauthHttpFixture = async (url: string, mode: IssuerConfig['mode'] = 'append') => {
  const fixture = await grantFixture(url, mode)
  const config = fixture.config
  const origin = config.oauth?.origin
  if (!origin) return invalid()
  const resource = origin + '/mcp'
  const openHttp = async (mount?: (app: NestExpressApplication) => void) => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig)
      .useValue(config)
      .compile()
    const app = module.createNestApplication<NestExpressApplication>({ logger: false })
    app.set('trust proxy', config.trustProxy)
    mountOAuthHttp(app, fixture.profiles.fetch)
    mountDelegatedMcp(app)
    mount?.(app)
    await app.init()
    const runtime = fixture.configureRuntime(app)
    const http = request(app.getHttpServer())
    const issue = async (form: URLSearchParams) => {
      const response = await http
        .post('/api/auth/oauth2/token')
        .type('form')
        .send((await fixture.sign(form)).toString())
      if (
        response.status !== 200 ||
        response.headers['set-cookie'] ||
        response.headers['cache-control'] !== 'no-store'
      )
        return invalid()
      return issued(Response.json(response.body))
    }
    const connect = async (
      client: Client = claude,
      owner = fixture.credentials,
      scopes: readonly string[] = ['meals:read', 'offline_access'],
      requested = scopes,
      lifetime: ApiKeyExpiresIn = '30d',
    ) => {
      const verifier = key()
      const state = key()
      const {
        client_id,
        redirect_uris: [redirect_uri],
      } = client
      const query = new URLSearchParams({
        client_id,
        redirect_uri,
        resource,
        state,
        response_type: 'code',
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        scope: requested.join(' '),
      })
      const begin = await http.get('/api/auth/oauth2/authorize?' + query)
      const cookies = begin.headers['set-cookie']
      if (
        begin.status !== 303 ||
        begin.headers['location'] !== '/connect' ||
        !Array.isArray(cookies) ||
        cookies.length !== 1
      )
        return invalid()
      const cookie = String(cookies[0]).split(';')[0]
      if (!cookie) return invalid()
      const view = await http.get('/connect').set('Cookie', cookie)
      const csrf = /name="csrf" value="([^"]+)"/.exec(view.text)?.[1]
      const formAction = /form-action ([^;]+)/.exec(
        String(view.headers['content-security-policy']),
      )?.[1]
      if (
        view.status !== 200 ||
        !csrf ||
        !redirect_uri ||
        formAction !== "'self'" ||
        String(view.headers['content-security-policy']).includes(redirect_uri)
      )
        return invalid()
      const approval = await http
        .post('/connect')
        .set('Cookie', cookie)
        .set('Origin', origin)
        .type('form')
        .send({
          decision: 'allow',
          lifetime,
          csrf,
          ...owner,
          ...Object.fromEntries(
            scopes.filter((scope) => scope.startsWith('mcp:')).map((scope) => [scope, 'yes']),
          ),
          ...(scopes.includes('meals:append') ? { append: 'yes' } : {}),
          ...(scopes.includes('offline_access') ? { offline: 'yes' } : {}),
        })
      const cleared = approval.headers['set-cookie']
      const decision = /form-action ([^;]+)/.exec(
        String(approval.headers['content-security-policy']),
      )?.[1]
      if (
        approval.status !== 200 ||
        approval.headers['location'] !== undefined ||
        approval.headers['cache-control'] !== 'no-store' ||
        approval.headers['pragma'] !== 'no-cache' ||
        approval.headers['referrer-policy'] !== 'no-referrer' ||
        !String(approval.headers['content-type']).startsWith('text/html') ||
        decision !== "'none'" ||
        !Array.isArray(cleared) ||
        cleared.length !== 1
      )
        return invalid()
      const expired = String(cleared[0])
      if (!expired.startsWith('__Host-oct-connect=;') || !expired.includes('Max-Age=0'))
        return invalid()
      const redirect = callbackUrl(approval.text)
      const params = redirect.searchParams
      const code = params.get('code')
      if (
        !code ||
        redirect.origin + redirect.pathname !== redirect_uri ||
        params.get('state') !== state ||
        params.get('iss') !== origin + '/api/auth'
      )
        return invalid()
      return issue(
        new URLSearchParams({
          grant_type: 'authorization_code',
          client_id,
          redirect_uri,
          resource,
          code,
          code_verifier: verifier,
        }),
      )
    }
    const renew = (client: Client, token: string) =>
      issue(
        new URLSearchParams({
          client_id: client.client_id,
          resource,
          refresh_token: token,
          grant_type: 'refresh_token',
        }),
      )
    const revoke = async (client: Client, token: string): Promise<request.Response> => {
      const signed = await fixture.sign(
        new URLSearchParams({ client_id: client.client_id, token }),
        'revoke',
      )
      return http.post('/api/auth/oauth2/revoke').type('form').send(signed.toString())
    }
    return { app, ...runtime, connect, renew, revoke }
  }
  return { ...fixture, openHttp }
}
