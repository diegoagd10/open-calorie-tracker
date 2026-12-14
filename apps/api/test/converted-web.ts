import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { sql } from 'drizzle-orm'
import { onTestFinished } from 'vite-plus/test'
import type { LoginInput } from '@open-calorie-tracker/shared'
import { webClient } from '../src/auth/web/better-auth/client.js'
import { signIn } from '../src/auth/web/better-auth/login.js'
import { registration } from '../src/auth/web/better-auth/registration.js'
import { UsersService } from '../src/users/users.service.js'
import { AppModule } from '../src/app.module.js'
import { WebProvider } from '../src/auth/web/web-provider.js'
import { AppConfig } from '../src/config/config.js'
import { Database } from '../src/db/database.js'
import { TEST_ENV } from './app.js'

export const createConvertedApp = async (config: AppConfig) => {
  const secret = config.webSecret
  if (!secret) throw new Error('The converted fixture needs a web secret')
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(config)
    .overrideProvider(WebProvider)
    .useFactory({
      inject: [Database, UsersService],
      factory: (database: Database, accounts: UsersService) => {
        const client = webClient(database, secret)
        return {
          signUp: registration(client, accounts),
          signIn: (input: LoginInput) => signIn(client, input),
        } satisfies Pick<WebProvider, 'signUp' | 'signIn'>
      },
    })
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
  const app = await createConvertedApp(config)
  onTestFinished(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true })
  })
  const database = app.get(Database)
  await database.db.run(sql`ALTER TABLE users DROP COLUMN password_hash`)
  await database.db.run(sql`
    CREATE TRIGGER first_signup BEFORE INSERT ON users
    WHEN NEW.email='owner@oct.invalid' AND EXISTS(SELECT 1 FROM users)
    BEGIN SELECT RAISE(ABORT,'owner_exists'); END
  `)
  return { app, config, database, web: app.get(WebProvider) }
}
