import { Injectable } from '@nestjs/common'
import { MCP_SCOPES } from '@open-calorie-tracker/shared'
import { z } from 'zod'
import { Database } from '../../db/database.js'
import { type ActiveIssuer, claimPermissions, effectivePermissions, validClaims } from './access.js'
import { clientProfile } from './clients.js'
import { GrantLifecycle } from './connections/lifecycle.js'
import type { Connection } from './connections/store.js'
import { OAuthRuntime } from './runtime.js'

const common = {
  client_id: z.string().min(1),
  client_assertion: z.string().min(1).optional(),
  client_assertion_type: z
    .literal('urn:ietf:params:oauth:client-assertion-type:jwt-bearer')
    .optional(),
}
const exchangeForm = z.discriminatedUnion('grant_type', [
  z.strictObject({
    ...common,
    grant_type: z.literal('authorization_code'),
    code: z.string().min(1),
    redirect_uri: z.string().min(1),
    resource: z.string(),
    code_verifier: z.string().regex(/^[\w.~-]{43,128}$/),
  }),
  z.strictObject({
    ...common,
    grant_type: z.literal('refresh_token'),
    refresh_token: z.string().min(1),
    resource: z.string().optional(),
    scope: z.string().min(1).optional(),
  }),
])
const revokeForm = z.strictObject({
  ...common,
  token: z.string().min(1),
  token_type_hint: z.enum(['access_token', 'refresh_token']).optional(),
})
const tokenResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  token_type: z.string().regex(/^Bearer$/i),
  scope: z.string().min(1),
  expires_in: z.int().positive().max(600),
})
const oauthError = z.object({
  error: z.enum([
    'invalid_client',
    'invalid_grant',
    'invalid_request',
    'invalid_scope',
    'invalid_target',
    'unsupported_grant_type',
  ]),
  error_description: z.string().optional(),
})
const headers = { 'Cache-Control': 'no-store', Pragma: 'no-cache' }
const failure = (error: string, status = 400) => Response.json({ error }, { status, headers })
const unavailable = () => failure('temporarily_unavailable', 503)
const invalid = () => failure('invalid_grant')
const duplicate = (params: URLSearchParams) => new Set(params.keys()).size !== params.size

type Exchange = z.infer<typeof exchangeForm>
type Pending = { pair: z.infer<typeof tokenResponse>; connection: Connection; replay: boolean }

const request = async (active: ActiveIssuer, path: 'token' | 'revoke', body: URLSearchParams) => {
  const url = active.config.origin + '/api/auth/oauth2/' + path
  const response = await active.issuer.handler(new Request(url, { method: 'POST', body }))
  if (response.status >= 500) throw new Error('Issuer unavailable')
  return response
}

@Injectable()
export class OAuthTokens {
  private readonly grants: GrantLifecycle
  private readonly inFlight = new Map<string, Promise<Response | Pending>>()

  constructor(
    database: Database,
    private readonly runtime: OAuthRuntime,
  ) {
    this.grants = new GrantLifecycle(database)
  }

  async exchange(form: URLSearchParams): Promise<Response> {
    const active = this.runtime.active
    if (!active) return new Response(null, { status: 404, headers })
    if (duplicate(form)) return failure('invalid_request')
    if (!['authorization_code', 'refresh_token'].includes(form.get('grant_type') ?? ''))
      return failure('unsupported_grant_type')
    const parsed = exchangeForm.safeParse(Object.fromEntries(form))
    if (!parsed.success) return failure('invalid_request')
    const input = parsed.data
    const client = clientProfile(input.client_id)
    const code = input.grant_type === 'authorization_code'
    if (!client || (code && client.redirectUri !== input.redirect_uri))
      return failure('invalid_client')
    if (input.resource !== undefined && input.resource !== active.config.origin + '/mcp')
      return failure('invalid_target')
    const body = new URLSearchParams(form)
    try {
      const { issuerHasher } = await import('./issuer.js')
      const digest = issuerHasher(active.config)(
        code ? input.code : input.refresh_token,
        input.grant_type,
      )
      const redeem = () => this.redeem(active, input, digest, body)
      const previous = this.inFlight.get(digest)
      const task = previous ? previous.then(redeem, redeem) : redeem()
      this.inFlight.set(digest, task)
      const result = await task.finally(() => {
        if (this.inFlight.get(digest) === task) this.inFlight.delete(digest)
      })
      if (result instanceof Response) return result
      return await this.deliver(active, result)
    } catch {
      return unavailable()
    }
  }

  private async redeem(
    active: ActiveIssuer,
    input: Exchange,
    digest: string,
    body: URLSearchParams,
  ): Promise<Pending | Response> {
    await this.grants.sweep()
    const code = input.grant_type === 'authorization_code'
    const binding = code ? await this.grants.forCode(digest) : await this.grants.forRefresh(digest)
    if (binding && binding.clientId !== input.client_id) return invalid()
    const replay = Boolean(
      binding?.spent && binding.replayUntil !== null && binding.replayUntil > Date.now(),
    )
    if (!code && binding && !binding.spent) {
      const requested = input.scope?.split(' ') ?? binding.tokenScopes
      if (!effectivePermissions(active.config.mode, requested, binding.scopes))
        return failure('invalid_scope')
    }
    const response = await request(active, 'token', body)
    const data: unknown = await response.json()
    if (!response.ok) {
      const error = oauthError.safeParse(data)
      if (!error.success) return unavailable()
      const { error: reason } = error.data
      if (binding?.spent && (reason === 'invalid_grant' || (!code && reason === 'invalid_scope'))) {
        const stillReplayable = replay && (await this.grants.forRefresh(digest))
        if (!stillReplayable) await this.grants.close(binding)
      }
      return failure(reason, response.status)
    }
    if (!binding) return invalid()
    const issued = tokenResponse.safeParse(data)
    let accepted = false
    try {
      if (
        !issued.success ||
        (binding.spent && !replay) ||
        (issued.data.refresh_token && !binding.scopes.includes('offline_access'))
      )
        return invalid()
      const pair = issued.data
      if (code) {
        const claims = await active.reader.introspect(pair.access_token)
        if (!claims.active || !claimPermissions(active.config, binding, claims, Date.now()))
          return invalid()
      }
      const { store } = this.grants
      const connection = code
        ? await store.activate(binding.clientId, binding.sub)
        : await store.current(binding.clientId, binding.sub)
      if (!connection) return invalid()
      const ceiling =
        code && active.config.mode === 'granular'
          ? [...new Set([...MCP_SCOPES, ...binding.scopes])]
          : undefined
      await this.grants.limitTokens(connection, code || replay ? undefined : digest, ceiling)
      if (code) await this.grants.sweep()
      accepted = true
      return { pair, connection, replay }
    } finally {
      if (!accepted && !replay) await this.grants.close(binding)
    }
  }

  private async deliver(active: ActiveIssuer, { pair, connection, replay }: Pending) {
    let settled = replay
    try {
      const claims = await active.reader.introspect(pair.access_token)
      if (!claims.active) return invalid()
      const current = await this.grants.store.current(connection.clientId, connection.sub)
      const now = Date.now()
      if (!current || current.grantId !== connection.grantId) return invalid()
      if (!validClaims(active.config, current, claims, now)) return invalid()
      const remaining =
        current.expiresAt === null ? pair.expires_in : Math.floor((current.expiresAt - now) / 1000)
      if (remaining <= 0) return invalid()
      const token = claims.scope.split(' ')
      const permissions = effectivePermissions(active.config.mode, token, current.scopes)
      settled = true
      if (!permissions) return failure('invalid_scope')
      const scope = [...permissions, ...token.filter((name) => name === 'offline_access')]
      return Response.json(
        { ...pair, scope: scope.join(' '), expires_in: Math.min(pair.expires_in, remaining) },
        { headers },
      )
    } finally {
      if (!settled) await this.grants.close(connection)
    }
  }

  async revoke(form: URLSearchParams): Promise<Response> {
    const active = this.runtime.active
    if (!active) return new Response(null, { status: 404, headers })
    const parsed = revokeForm.safeParse(Object.fromEntries(form))
    if (duplicate(form) || !parsed.success) return failure('invalid_request')
    const { client_id, token } = parsed.data
    const body = new URLSearchParams(form)
    body.delete('token_type_hint')
    try {
      const { issuerHasher } = await import('./issuer.js')
      const hash = issuerHasher(active.config)
      const subject = await this.grants.forRevocation(
        client_id,
        hash(token, 'access_token'),
        hash(token, 'refresh_token'),
      )
      const response = await request(active, 'revoke', body)
      if (!response.ok) {
        const parsedError = oauthError.safeParse(await response.json())
        if (!parsedError.success) return unavailable()
        const { error, error_description } = parsedError.data
        if (error !== 'invalid_request' || error_description !== 'token not found')
          return failure(error, response.status)
      }
      if (subject) await this.grants.close(subject)
      return new Response(null, { status: 200, headers })
    } catch {
      return unavailable()
    }
  }
}
