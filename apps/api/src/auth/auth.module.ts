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
import { withLegacySessions } from './web/legacy.js'
import { WebProvider } from './web/web-provider.js'

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessTokens,
    JwtAccess,
    {
      provide: WebProvider,
      inject: [Database, UsersService, AccessTokens, JwtAccess],
      useFactory: async (
        database: Database,
        accounts: UsersService,
        tokens: AccessTokens,
        jwt: JwtAccess,
      ): Promise<WebProvider> => {
        const { identity } = database
        if (identity.kind === 'manual') {
          const { ManualWebProvider } = await import('./web/manual-web-provider.js')
          return new ManualWebProvider(database, accounts, tokens)
        }
        const { BetterAuthWebProvider } = await import('./web/better-auth/provider.js')
        return withLegacySessions(
          new BetterAuthWebProvider(database, identity.secret, accounts),
          jwt,
        )
      },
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
