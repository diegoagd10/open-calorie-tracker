import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { AppModule } from '../src/app.module.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV } from './app.js'
import { bridgeDatabase } from './bridge-database.js'

export const createBridgeApp = async (config = AppConfig.fromEnv(TEST_ENV)) => {
  const database = await bridgeDatabase(config.databaseUrl)
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(config)
    .overrideProvider(Database)
    .useValue({ ...database, onApplicationShutdown: database.close })
    .compile()
  const app = module.createNestApplication<NestExpressApplication>({ logger: false })
  app.set('trust proxy', config.trustProxy)
  await app.init()
  return app
}
