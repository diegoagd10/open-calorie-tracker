import { mountDelegatedMcp } from './mcp/delegated-http.js'
import { mountOAuthHttp } from './auth/oauth/http/router.js'
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { AppModule } from './app.module.js'
import { AppConfig } from './config/config.js'

export const createApp = async (options?: {
  oauth?: { transport?: ClientMetadataResourceFetch }
}): Promise<NestExpressApplication> => {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    process.env['NODE_ENV'] === 'test' ? { logger: false } : {},
  )
  app.set('trust proxy', app.get(AppConfig).trustProxy)
  if (app.get(AppConfig).oauth) {
    mountOAuthHttp(app, options?.oauth?.transport)
    mountDelegatedMcp(app)
  }
  app.enableShutdownHooks()
  return app
}
