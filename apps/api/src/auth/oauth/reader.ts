import { z } from 'zod'
import { ServiceUnavailableException } from '@nestjs/common'
import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { OAuthConfig } from '../../config/oauth.js'
import type { Database } from '../../db/database.js'
import type { Issuer } from './issuer.js'

const active = z.object({
  active: z.literal(true),
  token_type: z.literal('Bearer'),
  iss: z.string(),
  aud: z.string(),
  exp: z.int(),
  client_id: z.string().min(1),
  sub: z.string().min(1),
  scope: z.string().min(1),
})

export const issuerReader = (issuer: Issuer, config: OAuthConfig) => {
  const resource = config.origin + '/mcp'
  const unavailable = () => new ServiceUnavailableException('OAuth reader unavailable')
  const inactive = { active: false } as const
  const introspect = async (token: string) => {
    if (!token || /\s/.test(token)) return inactive
    try {
      const result = await issuer.api.oauth2Introspect({
        body: {
          token,
          token_type_hint: 'access_token',
          client_id: config.readerId,
          client_secret: config.readerSecret,
        },
      })
      const parsed = active.safeParse(result)
      if (
        !parsed.success ||
        parsed.data.iss !== config.origin + '/api/auth' ||
        parsed.data.aud !== resource ||
        parsed.data.exp * 1000 <= Date.now() ||
        parsed.data.client_id.startsWith('oct_reader_')
      )
        return inactive
      return parsed.data
    } catch {
      throw unavailable()
    }
  }
  const verify = async (database: Database) => {
    try {
      const client = await database.db.get<{ id: string }>(sql`
    SELECT c.id FROM issuer_oauth_client c
    JOIN issuer_oauth_client_resource l ON c.clientId=l.clientId
    JOIN issuer_oauth_resource r ON l.resourceId=r.identifier
    WHERE c.clientId=${config.readerId} AND c.name='OCT internal reader'
      AND c.tokenEndpointAuthMethod='client_secret_post' AND c.disabled=0
      AND c.scopes='["meals:read"]' AND c.redirectUris='["https://oct.invalid/reader"]'
      AND c.grantTypes='["authorization_code"]' AND c.clientDiscoveryId IS NULL
      AND r.identifier=${resource} AND coalesce(r.disabled,0)=0
      AND (SELECT count(*) FROM issuer_oauth_client_resource WHERE clientId=c.clientId)=1
   `)
      if (!client || (await introspect(randomBytes(32).toString('base64url'))).active)
        throw unavailable()
    } catch {
      throw unavailable()
    }
  }
  return { verify, introspect }
}
