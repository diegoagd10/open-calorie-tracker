import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '../../..')
const secret = () => randomBytes(32).toString('hex')
const credentials = () => {
  return {
    OCT_PUBLIC_API_ORIGIN: 'https://owner.oct.invalid',
    OCT_ISSUER_SECRET: secret(),
    OCT_TOKEN_HASH_KEY: secret(),
    OCT_READER_ID: 'oct_reader_' + randomBytes(32).toString('base64url'),
    OCT_READER_SECRET: randomBytes(32).toString('base64url'),
  }
}
type Service = { environment: Record<string, string | null> }
type Rendered = { services: { api: Service; web: Service; seed?: Service } }
const compose = (oauth: Record<string, string>, verification = false) => {
  const env = {
    PATH: process.env['PATH'],
    HOME: process.env['HOME'],
    COMPOSE_PROJECT_NAME: 'oct-credentials-test',
    DATA_PATH: '/tmp/oct-credentials-test',
    OPEN_FOOD_FACTS_USER_AGENT: 'OCT/verification (https://oct.invalid)',
    OCT_WEB_SECRET: secret(),
    JWT_SECRET: secret(),
    API_KEY_SECRET: secret(),
    SEED_USER_USERNAME: 'tester',
    SEED_USER_PASSWORD: secret(),
    ...oauth,
  }
  const args = ['compose', '--env-file', '/dev/null', '-f', 'docker-compose.yml']
  if (verification) args.push('-f', 'docker-compose.verify.yml', '--profile', 'seed')
  const result = execFileSync('docker', [...args, 'config', '--format', 'json'], {
    cwd: root,
    env,
    encoding: 'utf8',
  })
  return (JSON.parse(result) as Rendered).services
}

const isolated = (service: Service) => {
  for (const key of Object.keys(service.environment)) {
    assert(
      !key.startsWith('OCT_') && !key.startsWith('JWT_') && key !== 'API_KEY_SECRET',
      'Unexpected web secret or issuer setting',
    )
  }
}

await test('Stack starts with OAuth off and no generated issuer credentials', () => {
  const { api, web } = compose({})
  assert.equal(api.environment['OCT_MCP_OAUTH'], 'off')
  for (const key of Object.keys(credentials())) assert(!api.environment[key], key)
  isolated(web)
})

for (const mode of ['read', 'append']) {
  await test('The API alone receives the supplied ' + mode + ' configuration', () => {
    const oauth = { ...credentials(), OCT_MCP_OAUTH: mode }
    const { api, web } = compose({ ...oauth, OCT_READER_FILE: '/private/outside-the-app' })
    for (const [key, value] of Object.entries(oauth)) assert(api.environment[key] === value, key)
    assert(!api.environment['OCT_READER_FILE'])
    isolated(web)
  })
}

await test('Disposable verification services ignore any inherited reader and issuer configuration', () => {
  const data = credentials()
  const { api, web, seed } = compose({ ...data, OCT_MCP_OAUTH: 'append' }, true)
  assert(seed)
  assert.equal(api.environment['OCT_MCP_OAUTH'], 'off')
  for (const key of Object.keys(data)) {
    assert(!api.environment[key], key)
    assert(!seed.environment[key], key)
  }
  isolated(web)
})
