import { expect, it } from 'vite-plus/test'
import { type ApiKeyActor, allowsRoute, allowsTool, userIdSchema } from './actors.js'

const userId = userIdSchema.parse(7)
const food: ApiKeyActor = { kind: 'api-key', userId, scopes: ['food-entries:write'] }

it('keeps account routes open to web sessions and closed to API keys', () => {
  expect(allowsRoute({ kind: 'web', userId }, undefined)).toBe(true)
  expect(allowsRoute(food, undefined)).toBe(false)
  expect(allowsRoute(food, 'food-entries:write')).toBe(true)
  expect(allowsRoute(food, 'food-entries:read')).toBe(false)
})

it('requires an explicit grant for every scope used by a tool', () => {
  const required = ['food-entries:write', 'serving-sizes:write'] as const
  expect(allowsTool(food, [])).toBe(false)
  expect(allowsTool(food, required)).toBe(false)
  expect(allowsTool({ ...food, scopes: ['serving-sizes:write'] }, required)).toBe(false)
  expect(allowsTool({ ...food, scopes: required }, required)).toBe(true)
})
