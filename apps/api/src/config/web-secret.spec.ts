import { randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vite-plus/test'
import { TEST_ENV } from '../../test/app.js'
import { AppConfig } from './config.js'

describe('web secret configuration', () => {
  it('blocks startup without a web secret', () => {
    expect(() => AppConfig.fromEnv({ ...TEST_ENV, OCT_WEB_SECRET: undefined })).toThrow()
  })

  it('accepts the independent API-only web secret', () => {
    const secret = randomBytes(32).toString('hex')
    const config = AppConfig.fromEnv({ ...TEST_ENV, OCT_WEB_SECRET: secret })
    expect(config.webSecret === secret).toBe(true)
  })

  it('rejects a secret below the minimum length', () => {
    const secret = randomBytes(32).toString('hex').slice(0, 31)
    expect(() => AppConfig.fromEnv({ ...TEST_ENV, OCT_WEB_SECRET: secret })).toThrow()
  })

  it.each(['JWT_SECRET', 'API_KEY_SECRET'] as const)('rejects reuse of %s', (key) => {
    expect(() => AppConfig.fromEnv({ ...TEST_ENV, OCT_WEB_SECRET: TEST_ENV[key] })).toThrow()
  })
})
