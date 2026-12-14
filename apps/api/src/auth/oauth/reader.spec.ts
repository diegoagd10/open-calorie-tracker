import { randomBytes } from 'node:crypto'
import { expect, it } from 'vite-plus/test'
import { Database } from '../../db/database.js'
import { createIssuer } from './issuer.js'
import { issuerReader } from './reader.js'

const secret = () => randomBytes(32).toString('base64url')

it('rejects an expired introspection result even when the issuer reports active', async () => {
  const database = await Database.connect(':memory:', secret())
  try {
    const config = {
      mode: 'read' as const,
      origin: 'https://oct.invalid',
      issuerSecret: secret(),
      tokenHashKey: secret(),
      readerId: 'oct_reader_' + secret(),
      readerSecret: secret(),
    }
    const issuer = createIssuer(database, config)
    const clock = Math.floor(Date.now() / 1000)
    const result = {
      active: true,
      token_type: 'Bearer',
      client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
      scope: 'meals:read',
      iss: config.origin + '/api/auth',
      aud: config.origin + '/mcp',
      sub: secret(),
      exp: clock + 60,
    }
    Object.assign(issuer.api, { oauth2Introspect: async () => result })
    const reader = issuerReader(issuer, config)
    const token = secret()
    expect((await reader.introspect(token)).active).toBe(true)
    result.exp = clock
    expect((await reader.introspect(token)).active).toBe(false)
    result.exp = clock - 60
    expect((await reader.introspect(token)).active).toBe(false)
  } finally {
    database.close()
  }
})
