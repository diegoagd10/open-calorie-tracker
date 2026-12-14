import { BadRequestException } from '@nestjs/common'
import { z } from 'zod'
import { clientProfile } from '../clients.js'

type Origin = { origin: string; mode: 'read' | 'append' }
const requestSchema = z.strictObject({
  client_id: z.string(),
  redirect_uri: z.string(),
  response_type: z.literal('code'),
  response_mode: z.literal('query').optional(),
  scope: z.string(),
  state: z.string().min(1),
  resource: z.string(),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal('S256'),
  prompt: z.enum(['none', 'consent', 'login', 'login consent', 'consent login']).optional(),
})

const invalid = (): never => {
  throw new BadRequestException('Invalid authorization request')
}

export const authorizeRequest = (config: Origin, params: URLSearchParams) => {
  if (new Set(params.keys()).size !== params.size) return invalid()
  const result = requestSchema.safeParse(Object.fromEntries(params))
  if (!result.success) return invalid()
  const data = result.data
  const client = clientProfile(data.client_id)
  const scopes = data.scope.split(' ')
  if (
    !client ||
    client.redirectUri !== data.redirect_uri ||
    data.resource !== config.origin + '/mcp' ||
    !scopes.includes('meals:read') ||
    new Set(scopes).size !== scopes.length ||
    scopes.some(
      (scope) =>
        scope !== 'meals:read' &&
        scope !== 'offline_access' &&
        !(config.mode === 'append' && scope === 'meals:append'),
    )
  )
    return invalid()
  return { client, scopes, state: data.state, challenge: data.code_challenge, prompt: data.prompt }
}

export type Authorization = ReturnType<typeof authorizeRequest>

export const continueRequest = (
  config: Origin,
  params: URLSearchParams,
  original?: Authorization,
) => {
  const next = new URLSearchParams(params)
  for (const key of ['ba_param', 'ba_iat', 'sig', 'exp']) next.delete(key)
  const request = authorizeRequest(config, next)
  if (request.prompt !== 'consent') return invalid()
  if (
    original &&
    (request.client.id !== original.client.id ||
      request.state !== original.state ||
      request.challenge !== original.challenge ||
      request.scopes.join(' ') !== original.scopes.join(' '))
  )
    return invalid()
  return request
}

export const finalCallback = (config: Origin, target: string, request: Authorization) => {
  if (!target.startsWith(request.client.redirectUri + '?') || target.includes('#')) return invalid()
  const url = new URL(target)
  const params = url.searchParams
  const code = params.get('code')
  if (
    params.size !== 3 ||
    !code ||
    params.get('iss') !== config.origin + '/api/auth' ||
    params.get('state') !== request.state
  )
    return invalid()
  return { redirect: url.href, code }
}
