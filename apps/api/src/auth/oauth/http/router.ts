import { styleSource } from './style.js'
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider'
import { BadRequestException, HttpException } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import type { ApiKeyExpiresIn } from '@open-calorie-tracker/shared'
import type { Request, Response, NextFunction } from 'express'
import { AppConfig } from '../../../config/config.js'
import { Database } from '../../../db/database.js'
import { AuthService } from '../../auth.service.js'
import { clientProfile } from '../clients.js'
import { OAuthConsent } from '../consent/consent.js'
import { authorizationMetadata, resourceMetadata } from '../metadata.js'
import { OAuthTokens } from '../tokens.js'
import { clearIntent, csrf, intentNonce, readDecision, setIntent } from './browser.js'
import { form, parameters } from './parameters.js'
import { OAuthRateLimit } from './rate-limit.js'
import { consentView, handoffView } from './view.js'

const resource = '/.well-known/oauth-protected-resource'
const metadata = '/.well-known/oauth-authorization-server/api/auth'
const authorize = '/api/auth/oauth2/authorize'
const connect = '/connect'
const token = '/api/auth/oauth2/token'
const revoke = '/api/auth/oauth2/revoke'
const methods = new Map([
  [resource, ['GET']],
  [resource + '/mcp', ['GET']],
  [metadata, ['GET']],
  [authorize, ['GET']],
  [connect, ['GET', 'POST']],
  [token, ['POST']],
  [revoke, ['POST']],
])
export const oauthHttpEndpoints = () =>
  [...methods].flatMap(([path, verbs]) => verbs.map((verb) => verb + ' ' + path))

const bad = (): never => {
  throw new BadRequestException()
}
const fail = (res: Response, status: number, error = 'invalid_request') =>
  res.status(status).json({ error })
const redirect = (res: Response, location: string) =>
  res.status(303).set('Location', location).end()
const policy = (formAction: `'self'` | `'none'`) =>
  `default-src 'none'; style-src ${styleSource}; frame-ancestors 'none'; base-uri 'none'; form-action ${formAction}`
const handoff = (res: Response, client: { name: string }, location: string) => {
  res.set('Cache-Control', 'no-store')
  res.set('Referrer-Policy', 'no-referrer')
  res.set('Content-Security-Policy', policy(`'none'`))
  return res.status(200).type('html').send(handoffView(client, location))
}

export const mountOAuthHttp = (
  app: NestExpressApplication,
  transport?: ClientMetadataResourceFetch,
) => {
  const config = app.get(AppConfig).oauth
  if (!config) return
  const consent = new OAuthConsent(app.get(Database), config, app.get(AuthService), transport)
  const tokens = app.get(OAuthTokens)
  const ipLimit = new OAuthRateLimit(120)
  const clientLimit = new OAuthRateLimit(600)

  const render = async (
    res: Response,
    nonce: string,
    status: number,
    selected?: readonly string[],
    lifetime?: ApiKeyExpiresIn,
  ) => {
    const intent = await consent.inspect(nonce)
    if (status !== 200) setIntent(res, nonce, intent.expiresAt)
    res.set('Referrer-Policy', 'same-origin')
    res.set('Content-Security-Policy', policy(`'self'`))
    res
      .status(status)
      .type('html')
      .send(consentView(intent, csrf(config.issuerSecret, nonce), status, selected, lifetime))
  }

  const decide = async (req: Request, res: Response, ip: string) => {
    if (req.headers.origin !== config.origin) return bad()
    const nonce = intentNonce(req)
    const params = await form(req)
    const { client, scopes } = await consent.inspect(nonce)
    const input = readDecision(params, config.issuerSecret, nonce, scopes)
    if (!clientLimit.allow(client.id)) return fail(res, 429, 'slow_down')
    if (input.accept && input.scopes.every((scope) => scope === 'offline_access'))
      return render(res, nonce, 400, input.scopes, input.lifetime)
    const result = await consent.decide(nonce, input, ip)
    if ('retry' in result)
      return render(
        res,
        result.retry,
        result.status,
        input.accept ? input.scopes : undefined,
        input.accept ? input.lifetime : undefined,
      )
    clearIntent(res)
    return handoff(res, client, result.redirect)
  }

  const handle = async (req: Request, res: Response, path: string, query: string) => {
    const ip = req.ip
    if (!ip || !ipLimit.allow(ip)) return fail(res, 429, 'slow_down')
    if (
      req.method === 'GET' &&
      (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0)
    )
      return bad()
    if (path !== authorize && query) return bad()
    if (path === metadata) return res.json(authorizationMetadata(config))
    if (path === resource || path === resource + '/mcp') return res.json(resourceMetadata(config))
    if (path === connect) {
      if (req.method === 'GET') return render(res, intentNonce(req), 200)
      return decide(req, res, ip)
    }
    if (req.headers.authorization !== undefined) return fail(res, 401, 'invalid_client')
    const input = path === authorize ? parameters(query) : await form(req)
    const client = clientProfile(input.get('client_id') ?? '')
    if (!clientLimit.allow(client?.id ?? 'unknown')) return fail(res, 429, 'slow_down')
    if (path === authorize) {
      const result = await consent.begin(input)
      if ('redirect' in result) return redirect(res, result.redirect)
      const intent = await consent.inspect(result.nonce)
      setIntent(res, result.nonce, intent.expiresAt)
      return redirect(res, connect)
    }
    const response = path === token ? await tokens.exchange(input) : await tokens.revoke(input)
    const text = await response.text()
    res.status(response.status)
    if (!text) return res.end()
    return res.type('json').send(text)
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    const url = req.originalUrl
    const start = url.indexOf('?')
    const path = start < 0 ? url : url.slice(0, start)
    const allowed = methods.get(path)
    if (!allowed) return next()
    res.set({
      'Cache-Control': 'no-store',
      Pragma: 'no-cache',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    })
    if (!allowed.includes(req.method)) {
      res.set('Allow', allowed.join(', '))
      fail(res, 405)
      return
    }
    void handle(req, res, path, start < 0 ? '' : url.slice(start + 1)).catch((error: unknown) => {
      const status = error instanceof HttpException ? error.getStatus() : 503
      if (status >= 500) fail(res, 503, 'temporarily_unavailable')
      else fail(res, status)
    })
  })
}
