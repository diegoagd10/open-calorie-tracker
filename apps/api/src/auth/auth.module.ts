import { Module } from '@nestjs/common'
import { AppConfig } from '../config/config.js'
import { Database } from '../db/database.js'
import { UsersModule } from '../users/users.module.js'
import { UsersService } from '../users/users.service.js'
import { AccessTokenGuard } from './access-token.guard.js'
import { AccessTokens } from './access-tokens.js'
import { ApiKeyAccess } from './api-keys/api-key-access.js'
import { ApiKeysService } from './api-keys/api-keys.service.js'
import { AuthController } from './auth.controller.js'
import { AuthService } from './auth.service.js'
import { JwtAccess } from './jwt-access.js'
import { OAuthAccess } from './oauth/access.js'
import { OAuthTokens } from './oauth/tokens.js'
import { OAuthMode } from './oauth/mode.js'
import { OAuthRuntime } from './oauth/runtime.js'
import { BetterAuthWebProvider } from './web/better-auth/provider.js'
import { withLegacySessions } from './web/legacy.js'
import { WebProvider } from './web/web-provider.js'

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    OAuthRuntime,
    OAuthMode,
    OAuthAccess,
    OAuthTokens,
    AuthService,
    AccessTokens,
    JwtAccess,
    {
      provide: WebProvider,
      inject: [Database, UsersService, JwtAccess],
      useFactory: (database: Database, accounts: UsersService, jwt: JwtAccess): WebProvider =>
        withLegacySessions(
          new BetterAuthWebProvider(database, database.identity.secret, accounts),
          jwt,
        ),
    },
    AccessTokenGuard,
    ApiKeyAccess,
    {
      provide: ApiKeysService,
      inject: [Database, AppConfig],
      useFactory: (database: Database, config: AppConfig) =>
        new ApiKeysService(database, config.apiKeySecret),
    },
  ],
  exports: [
    OAuthRuntime,
    OAuthAccess,
    OAuthTokens,
    AuthService,
    JwtAccess,
    WebProvider,
    AccessTokens,
    AccessTokenGuard,
    ApiKeysService,
    ApiKeyAccess,
  ],
})
export class AuthModule {}
