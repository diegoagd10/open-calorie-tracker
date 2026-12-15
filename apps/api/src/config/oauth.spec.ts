import { randomBytes } from 'node:crypto'
import { describe, it, expect } from 'vite-plus/test'
import { TEST_ENV } from '../../test/app.js'
import { AppConfig } from './config.js'

const secret = () => randomBytes(32).toString('base64url')
const enabled = () => ({
  ...TEST_ENV,
  OCT_MCP_OAUTH: 'read',
  OCT_PUBLIC_API_ORIGIN: 'https://oct.invalid',
  OCT_ISSUER_SECRET: secret(),
  OCT_TOKEN_HASH_KEY: secret(),
  OCT_READER_ID: 'oct_reader_' + secret(),
  OCT_READER_SECRET: secret(),
})

describe('OAuth issuer configuration', () => {
  it('keeps the disabled API independent of OAuth settings', () => {
    for (const env of [
      TEST_ENV,
      { ...TEST_ENV, OCT_MCP_OAUTH: 'off', OCT_ISSUER_SECRET: 'ignored' },
    ]) {
      const result = AppConfig.fromEnv(env)
      expect('oauth' in result && result.oauth !== undefined).toBe(false)
    }
  })
  it.each(['read', 'append', 'granular'])(
    'requires configured issuer and reader for %s',
    (mode) => {
      const env = { ...enabled(), OCT_MCP_OAUTH: mode }
      const config = AppConfig.fromEnv(env)
      expect('oauth' in config && config.oauth !== undefined).toBe(true)
    },
  )
  it.each([
    'OCT_PUBLIC_API_ORIGIN',
    'OCT_ISSUER_SECRET',
    'OCT_TOKEN_HASH_KEY',
    'OCT_READER_ID',
    'OCT_READER_SECRET',
  ])('rejects missing %s at startup', (name) => {
    expect(() => AppConfig.fromEnv({ ...enabled(), [name]: undefined })).toThrow()
  })
  it.each([
    ' https://oct.invalid',
    'http://oct.invalid',
    'https://oct.invalid/',
    'https://oct.invalid/path',
    'https://user@oct.invalid',
    'https://oct.invalid?query',
    'https://oct.invalid#fragment',
  ])('requires an exact HTTPS origin instead of %s', (origin) => {
    expect(() => AppConfig.fromEnv({ ...enabled(), OCT_PUBLIC_API_ORIGIN: origin })).toThrow()
  })
  it.each(['OCT_ISSUER_SECRET', 'OCT_TOKEN_HASH_KEY'] as const)(
    'requires an independent random %s',
    (name) => {
      const env = enabled()
      const reused = [
        env.OCT_WEB_SECRET,
        env.API_KEY_SECRET,
        env.JWT_SECRET,
        env.OCT_READER_SECRET,
        name === 'OCT_TOKEN_HASH_KEY' ? env.OCT_ISSUER_SECRET : env.OCT_TOKEN_HASH_KEY,
      ]
      for (const value of [secret().slice(0, 31), ' '.repeat(32), ...reused])
        expect(() => AppConfig.fromEnv({ ...env, [name]: value })).toThrow()
    },
  )
  it.each(['JWT_SECRET', 'API_KEY_SECRET', 'OCT_WEB_SECRET'])(
    'keeps reader material separate from %s',
    (name) => {
      const env = enabled()
      expect(() => AppConfig.fromEnv({ ...env, [name]: env.OCT_READER_SECRET })).toThrow()
    },
  )
  it('refuses an unrecognized mode', () => {
    expect(() => AppConfig.fromEnv({ ...enabled(), OCT_MCP_OAUTH: 'other' })).toThrow()
  })
})
