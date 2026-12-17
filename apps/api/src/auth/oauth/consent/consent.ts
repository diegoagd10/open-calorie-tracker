import {
  type ClientMetadataResourceFetch,
  verifyOAuthQueryParams,
} from '@better-auth/oauth-provider'
import { BadRequestException, HttpException } from '@nestjs/common'
import { type ApiKeyExpiresIn, loginSchema } from '@open-calorie-tracker/shared'
import type { IssuerConfig } from '../../../config/oauth.js'
import type { Database } from '../../../db/database.js'
import type { AuthService } from '../../auth.service.js'
import { ConnectionStore } from '../connections/store.js'
import { issuerHasher } from '../issuer.js'
import { scopePermissions } from '../scopes.js'
import { approveSubject, consentIssuer, signQuery } from './action.js'
import { authorizeRequest, continueRequest, finalCallback, type Authorization } from './request.js'

type Decision =
  | { accept: false }
  | {
      accept: true
      username: string
      password: string
      scopes: readonly string[]
      lifetime: ApiKeyExpiresIn
    }
const invalid = (): never => {
  throw new BadRequestException('Invalid authorization request')
}
type Pending = Awaited<ReturnType<ConnectionStore['readIntent']>>

export class OAuthConsent {
  private readonly store: ConnectionStore
  private readonly issuer: ReturnType<typeof consentIssuer>
  constructor(
    private readonly database: Database,
    private readonly config: IssuerConfig,
    private readonly auth: AuthService,
    transport?: ClientMetadataResourceFetch,
  ) {
    this.store = new ConnectionStore(database)
    this.issuer = consentIssuer(database, config, transport)
  }

  private decline(request: Authorization, error: 'access_denied' | 'login_required') {
    const query = new URLSearchParams({
      error,
      state: request.state,
      iss: this.config.origin + '/api/auth',
    })
    return { redirect: request.client.redirectUri + '?' + query }
  }

  async begin(params: URLSearchParams) {
    const request = authorizeRequest(this.config, params)
    if (request.prompt === 'none') return this.decline(request, 'login_required')
    const query = await signQuery(this.issuer, this.config, params, request)
    const nonce = await this.store.issueIntent({ clientId: request.client.id, query })
    return { nonce }
  }

  private async validate(intent: Pending) {
    if (!intent || !(await verifyOAuthQueryParams(intent.query, this.config.issuerSecret)))
      return invalid()
    const request = continueRequest(this.config, new URLSearchParams(intent.query))
    if (request.client.id !== intent.clientId) return invalid()
    return { request, query: intent.query, expiresAt: intent.expiresAt }
  }

  async inspect(nonce: string) {
    const { request, expiresAt } = await this.validate(await this.store.readIntent(nonce))
    return { client: request.client, scopes: request.scopes, expiresAt }
  }

  async decide(nonce: string, input: Decision, ip: string) {
    const { request, query } = await this.validate(await this.store.consumeIntent(nonce))
    if (!input.accept) return this.decline(request, 'access_denied')
    const { scopes } = input
    if (
      !scopePermissions(scopes, this.config.mode) ||
      scopes.some((scope) => !request.scopes.includes(scope))
    )
      return invalid()
    const login = loginSchema.safeParse(input)
    if (!login.success) return invalid()
    let ownerId
    try {
      ownerId = await this.auth.confirmOwner(login.data, ip)
    } catch (error) {
      if (!(error instanceof HttpException) || ![401, 423, 429].includes(error.getStatus()))
        throw error
      const retry = await this.store.retryIntent(nonce)
      if (!retry) return invalid()
      return { retry, status: error.getStatus() }
    }
    const redirect = await approveSubject(
      this.database,
      this.issuer,
      this.config,
      query,
      request,
      scopes,
      async (sub, target) => {
        const callback = finalCallback(this.config, target, request)
        const authorizationCodeId = issuerHasher(this.config)(callback.code, 'authorization_code')
        const approved = await this.store.approve({
          nonce,
          ownerId,
          sub,
          scopes,
          authorizationCodeId,
          lifetime: input.lifetime,
        })
        if (!approved) return invalid()
        return callback.redirect
      },
    )
    return { redirect }
  }
}
