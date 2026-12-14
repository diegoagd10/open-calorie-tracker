import { Injectable } from '@nestjs/common'
import {
  API_ACCESS_TOKEN_TTL_SECONDS,
  API_SCOPES,
  type ApiTokenResponse,
} from '@open-calorie-tracker/shared'
import { AuthService } from '../auth.service.js'
import { type ApiKeyActor, userIdSchema } from '../policy/actors.js'
import { ApiKeysService } from './api-keys.service.js'

@Injectable()
export class ApiKeyAccess {
  constructor(
    private readonly keys: ApiKeysService,
    private readonly auth: AuthService,
  ) {}

  async exchange(apiKey: string): Promise<ApiTokenResponse> {
    const actor = await this.resolveKey(apiKey)
    return {
      accessToken: await this.auth.issueAccessToken(actor),
      tokenType: 'Bearer',
      expiresIn: API_ACCESS_TOKEN_TTL_SECONDS,
      scopes: [...actor.scopes],
    }
  }

  async resolveJwt(credential: string): Promise<ApiKeyActor | null> {
    const actor = await this.auth.verifyAccessToken(credential)
    return actor?.kind === 'api-key' ? actor : null
  }

  async resolveKey(apiKey: string): Promise<ApiKeyActor> {
    const userId = userIdSchema.parse(await this.keys.registerUse(apiKey))
    return { kind: 'api-key', userId, scopes: API_SCOPES }
  }
}
