import { Test } from '@nestjs/testing'
import { randomBytes } from 'node:crypto'
import { expect, it } from 'vite-plus/test'
import { AppModule } from '../src/app.module.js'
import { AppConfig } from '../src/config/config.js'
import { TEST_ENV } from './app.js'

it('blocks enabled startup without an installed reader, leaving provisioning to the CLI', async () => {
  const key = () => randomBytes(32).toString('base64url')
  const config = AppConfig.fromEnv({
    ...TEST_ENV,
    OCT_MCP_OAUTH: 'read',
    OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
    OCT_ISSUER_SECRET: key(),
    OCT_TOKEN_HASH_KEY: key(),
    OCT_READER_ID: 'oct_reader_' + key(),
    OCT_READER_SECRET: key(),
  })
  const app = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AppConfig)
    .useValue(config)
    .compile()
  try {
    await expect(app.init().then(() => undefined)).rejects.toThrow('OAuth reader unavailable')
  } finally {
    await app.close()
  }
})
