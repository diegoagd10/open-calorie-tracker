import { Module } from '@nestjs/common'
import { AppConfig } from '../config/config.js'
import { Database } from '../db/database.js'
import { UsersModule } from '../users/users.module.js'
import { AccessTokenGuard } from './access-token.guard.js'
import { AccessTokens } from './access-tokens.js'
import { ApiKeyAccess } from './api-keys/api-key-access.js'
import { ApiKeysService } from './api-keys/api-keys.service.js'
import { AuthController } from './auth.controller.js'
import { AuthService } from './auth.service.js'
import { ManualWebProvider } from './web/manual-web-provider.js'
import { WebProvider } from './web/web-provider.js'

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessTokens,
    { provide: WebProvider, useClass: ManualWebProvider },
    AccessTokenGuard,
    ApiKeyAccess,
    {
      provide: ApiKeysService,
      inject: [Database, AppConfig],
      useFactory: (database: Database, config: AppConfig) =>
        new ApiKeysService(database, config.apiKeySecret),
    },
  ],
  exports: [AuthService, WebProvider, AccessTokens, AccessTokenGuard, ApiKeysService, ApiKeyAccess],
})
export class AuthModule {}
