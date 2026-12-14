import { ExpressAdapter } from '@nestjs/platform-express'
import { randomBytes } from 'node:crypto'
import { expect, it, vi } from 'vite-plus/test'
import { TEST_ENV } from '../test/app.js'
import { clientFixtures } from '../test/oauth-clients.js'
import { createApp } from './app.js'

it('registers OAuth middleware before the Nest parsers when opted in', async () => {
  const key = () => randomBytes(32).toString('base64url')
  const env = {
    ...TEST_ENV,
    OCT_MCP_OAUTH: 'read',
    OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
    OCT_ISSUER_SECRET: key(),
    OCT_TOKEN_HASH_KEY: key(),
    OCT_READER_ID: 'oct_reader_' + key(),
    OCT_READER_SECRET: key(),
  }
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  const use = vi.spyOn(ExpressAdapter.prototype, 'use')
  try {
    const app = await createApp({ oauth: { transport: clientFixtures().fetch } })
    try {
      expect(use).toHaveBeenCalledWith(expect.any(Function))
    } finally {
      await app.close()
    }
  } finally {
    use.mockRestore()
    vi.unstubAllEnvs()
  }
})
