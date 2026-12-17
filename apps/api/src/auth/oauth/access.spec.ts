import { randomUUID } from 'node:crypto'
import { expect, it } from 'vite-plus/test'
import { userIdSchema } from '../policy/actors.js'
import { MCP_SCOPES } from '@open-calorie-tracker/shared'
import { delegatedActor, effectivePermissions } from './access.js'

const config = { origin: 'https://oct.invalid', mode: 'append' as const }
const clientId = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const now = Date.now()
const connection = {
  ownerId: userIdSchema.parse(5),
  clientId,
  revision: 1,
  grantId: randomUUID(),
  sub: randomUUID(),
  scopes: ['meals:read', 'offline_access'],
  expiresAt: now + 300_000,
}
const claims = {
  active: true as const,
  token_type: 'Bearer' as const,
  iss: config.origin + '/api/auth',
  aud: config.origin + '/mcp',
  client_id: clientId,
  sub: connection.sub,
  scope: 'meals:read offline_access',
  exp: Math.floor(now / 1000) + 300,
}

it('maps only a currently valid grant to a delegated actor and hides the technical subject', () => {
  expect(delegatedActor(config, connection, claims, now)).toEqual({
    kind: 'oauth',
    userId: connection.ownerId,
    clientId,
    grantId: connection.grantId,
    permissions: ['meals:read'],
  })
  expect(
    delegatedActor(config, connection, { ...claims, scope: 'meals:read' }, now)?.permissions,
  ).toEqual(['meals:read'])
  expect(delegatedActor(config, { ...connection, expiresAt: now }, claims, now)).toBeNull()
  expect(delegatedActor(config, { ...connection, expiresAt: null }, claims, now)?.userId).toBe(
    connection.ownerId,
  )
  expect(
    delegatedActor(config, connection, { ...claims, exp: Math.floor(now / 1000) }, now),
  ).toBeNull()
  expect(delegatedActor(config, connection, { ...claims, iss: config.origin }, now)).toBeNull()
  expect(
    delegatedActor(config, connection, { ...claims, aud: config.origin + '/mcp/' }, now),
  ).toBeNull()
  expect(delegatedActor(config, connection, { ...claims, sub: randomUUID() }, now)).toBeNull()
  expect(
    delegatedActor(
      config,
      connection,
      { ...claims, client_id: 'https://chatgpt.com/oauth/client.json' },
      now,
    ),
  ).toBeNull()
  expect(
    delegatedActor(config, connection, { ...claims, scope: 'meals:read meals:append' }, now)
      ?.permissions,
  ).toEqual(['meals:read'])
})

it('requires a known client, an explicit grant and the server mode for each permission', () => {
  const alias = clientId + '/'
  expect(
    delegatedActor(
      config,
      { ...connection, clientId: alias },
      { ...claims, client_id: alias },
      now,
    ),
  ).toBeNull()
  const grant = { ...connection, scopes: ['meals:read', 'meals:append'] }
  const append = { ...claims, scope: 'meals:read meals:append' }
  expect(delegatedActor(config, grant, append, now)?.permissions).toEqual([
    'meals:read',
    'meals:append',
  ])
  expect(delegatedActor({ ...config, mode: 'read' }, grant, append, now)).toBeNull()
  expect(
    delegatedActor(config, grant, { ...claims, scope: 'meals:read offline_access' }, now)
      ?.permissions,
  ).toEqual(['meals:read'])
  for (const scope of [
    'meals:append',
    'offline_access',
    'meals:read meals:read',
    'meals:read food-entries:write',
    'meals:read  meals:append',
  ]) {
    expect(delegatedActor(config, grant, { ...claims, scope }, now)).toBeNull()
  }
})

it('grants a granular token the owner’s current tools whatever its own scope', () => {
  const catalog = [...MCP_SCOPES, 'offline_access']
  const legacy = ['meals:read', 'meals:append', 'offline_access']
  expect(effectivePermissions('granular', catalog, ['mcp:get_meals', 'offline_access'])).toEqual([
    'mcp:get_meals',
  ])
  expect(effectivePermissions('granular', legacy, ['mcp:get_meals', 'mcp:get_daily_log'])).toEqual([
    'mcp:get_meals',
    'mcp:get_daily_log',
  ])
  expect(effectivePermissions('granular', legacy, legacy)).toEqual(['meals:read', 'meals:append'])
  expect(effectivePermissions('granular', ['mcp:log_water'], ['mcp:get_meals'])).toEqual([
    'mcp:get_meals',
  ])
  expect(effectivePermissions('granular', ['offline_access'], catalog)).toEqual(MCP_SCOPES)
  expect(effectivePermissions('granular', ['mcp:get_meals', 'mcp:get_meals'], catalog)).toBeNull()
  expect(effectivePermissions('granular', ['food-entries:write'], catalog)).toBeNull()
  expect(effectivePermissions('granular', catalog, ['offline_access'])).toBeNull()
  expect(effectivePermissions('append', catalog.concat('meals:read'), legacy)).toEqual([
    'meals:read',
  ])
})
