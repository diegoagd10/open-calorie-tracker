import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { onTestFinished } from 'vite-plus/test'
import { AppModule } from '../src/app.module.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { bridgeDatabase } from './bridge-database.js'
import { rehearseCutover } from './web-cutover.js'
import { TEST_ENV } from './app.js'

export const createConvertedApp = async (config: AppConfig) => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(config)
    .compile()
  const app = module.createNestApplication<NestExpressApplication>({ logger: false })
  app.set('trust proxy', config.trustProxy)
  await app.init()
  return app
}

export const convertedWeb = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-web-'))
  const config = AppConfig.fromEnv({
    ...TEST_ENV,
    DATABASE_URL: `file:${join(dir, 'isolated.sqlite')}`,
    OCT_WEB_SECRET: randomBytes(32).toString('hex'),
  })
  const prior = await bridgeDatabase(config.databaseUrl)
  try {
    await rehearseCutover(prior.db, config)
  } finally {
    prior.close()
  }
  const app = await createConvertedApp(config)
  onTestFinished(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const database = app.get(Database)
  return { app, config, database, web: app.get(WebProvider) }
}
