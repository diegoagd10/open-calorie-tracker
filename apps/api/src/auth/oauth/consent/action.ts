import {
  type ClientMetadataResourceFetch,
  verifyOAuthQueryParams,
} from '@better-auth/oauth-provider'
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common'
import { createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { issuerVerification } from '../schema.js'
import { z } from 'zod'
import type { IssuerConfig } from '../../../config/oauth.js'
import type { Database } from '../../../db/database.js'
import { createIssuer } from '../issuer.js'
import { continueRequest, type Authorization } from './request.js'

const plugin = {
  id: 'oct-consent',
  endpoints: {
    openSubject: createAuthEndpoint.serverOnly(
      {
        method: 'POST',
        body: z.strictObject({ oauth_query: z.string() }),
      },
      async (ctx) => {
        const adapter = ctx.context.internalAdapter
        const user = await adapter.createUser(
          {
            name: 'Connection',
            email: randomBytes(32).toString('hex') + '@oct.invalid',
            emailVerified: false,
          },
          { method: 'admin' },
        )
        try {
          const session = await adapter.createSession(user.id)
          ctx.setHeader('x-oct-sub', user.id)
          await setSessionCookie(ctx, { user, session })
          return ctx.json({ url: '' })
        } catch (error) {
          await adapter.deleteUser(user.id)
          throw error
        }
      },
    ),
  },
}

export const consentIssuer = (
  database: Database,
  config: IssuerConfig,
  transport?: ClientMetadataResourceFetch,
) => createIssuer(database, config, [plugin], transport)
export type ConsentIssuer = ReturnType<typeof consentIssuer>

const invalid = (): never => {
  throw new BadRequestException('Invalid approval request')
}

const privateQuery = async (config: IssuerConfig, target: string, expected: Authorization) => {
  if (!target.startsWith('/connect?') && !target.startsWith(config.origin + '/connect?'))
    return invalid()
  const url = new URL(target, config.origin)
  const query = url.search.slice(1)
  if (url.hash || !(await verifyOAuthQueryParams(query, config.issuerSecret))) return invalid()
  continueRequest(config, url.searchParams, expected)
  return query
}

export const signQuery = async (
  issuer: ConsentIssuer,
  config: IssuerConfig,
  params: URLSearchParams,
  expected: Authorization,
) => {
  const query = new URLSearchParams(params)
  query.set('prompt', 'consent')
  const response = await issuer.handler(
    new Request(config.origin + '/api/auth/oauth2/authorize?' + query, {
      headers: { accept: 'application/json' },
    }),
  )
  if (response.status >= 500) throw new ServiceUnavailableException('Authorization unavailable')
  if (response.status !== 200) return invalid()
  const target = z.object({ url: z.string() }).safeParse(await response.json())
  if (!target.success) return invalid()
  return privateQuery(config, target.data.url, expected)
}

export const approveSubject = async (
  database: Database,
  issuer: ConsentIssuer,
  config: IssuerConfig,
  query: string,
  request: Authorization,
  scopes: readonly string[],
  publish: (sub: string, url: string) => Promise<string>,
) => {
  const { response, headers } = await issuer.api.openSubject({
    body: { oauth_query: query },
    headers: new Headers({ accept: 'application/json' }),
    returnHeaders: true,
  })
  const sub = headers.get('x-oct-sub')
  if (!sub) return invalid()
  try {
    const continuation = await privateQuery(config, response.url, request)
    const cookie = headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ')
    if (!cookie) return invalid()
    const result = await issuer.api.oauth2Consent({
      body: { accept: true, scope: scopes.join(' '), oauth_query: continuation },
      headers: new Headers({ origin: config.origin, cookie, accept: 'application/json' }),
    })
    return await publish(sub, result.url)
  } catch (error) {
    const { internalAdapter } = await issuer.$context
    try {
      await database.db.delete(issuerVerification).where(sql`
      CASE WHEN json_valid(${issuerVerification.value}) THEN
       json_extract(${issuerVerification.value}, '$.type')='authorization_code'
       AND json_extract(${issuerVerification.value}, '$.userId')=${sub}
      ELSE 0 END`)
    } finally {
      await internalAdapter.deleteUser(sub)
    }
    throw error
  }
}
