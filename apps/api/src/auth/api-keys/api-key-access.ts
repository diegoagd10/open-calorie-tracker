import { Injectable } from '@nestjs/common'
import { API_ACCESS_TOKEN_TTL_SECONDS, type ApiTokenResponse } from '@open-calorie-tracker/shared'
import { AccessTokens } from '../access-tokens.js'
import type { ApiKeyActor } from '../policy/actors.js'
import { ApiKeysService } from './api-keys.service.js'

@Injectable()
export class ApiKeyAccess {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly tokens: AccessTokens,
  ) {}

  async exchange(apiKey: string): Promise<ApiTokenResponse> {
    const actor = await this.keys.registerUse(apiKey, 'exchange')
    return {
      accessToken: await this.tokens.issueAccessToken(actor),
      tokenType: 'Bearer',
      expiresIn: API_ACCESS_TOKEN_TTL_SECONDS,
      scopes: [...actor.scopes],
    }
  }

  resolveJwt(credential: string): Promise<ApiKeyActor | null> {
    return this.tokens.verifyAccessToken(credential)
  }

  resolveKey(apiKey: string): Promise<ApiKeyActor> {
    return this.keys.registerUse(apiKey, 'mcp')
  }
}
