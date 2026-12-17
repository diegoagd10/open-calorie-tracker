import { describe, expect, it } from 'vite-plus/test'
import {
  connectionAccessSchema,
  connectionAccessSettingsSchema,
  connectionChangesSchema,
  connectionSettingsSchema,
  connectionToolsSchema,
  waitingChangesSchema,
} from './connections'
import { MCP_OPERATIONS } from './mcp'

const grant = {
  grantId: '6f1b2a7e-3c4d-4e5f-8a9b-0c1d2e3f4a5b',
  client: 'Claude',
  approvedAt: '2026-12-17T18:32:08.191Z',
  expiresAt: null,
}
const access = { ...grant, tools: ['get_meals', 'log_water'], offline: true }

describe('connectionChangesSchema', () => {
  it('accepts tools turned on and off', () => {
    const body = { changes: { get_meals: false, log_water: true } }
    expect(connectionChangesSchema.parse(body)).toEqual(body)
  })

  it.each([
    ['no changes', { changes: {} }],
    ['an unknown tool', { changes: { drop_tables: true } }],
    ['a value that is not on or off', { changes: { get_meals: 'on' } }],
    ['a whole tool list', { tools: ['get_meals'] }],
    ['an extra field', { changes: { get_meals: true }, scopes: ['mcp:get_meals'] }],
  ])('rejects %s', (_, body) => {
    expect(connectionChangesSchema.safeParse(body).success).toBe(false)
  })
})

describe('connectionToolsSchema', () => {
  it('reads the tools a change leaves on', () => {
    expect(connectionToolsSchema.parse({ tools: MCP_OPERATIONS })).toEqual({
      tools: MCP_OPERATIONS,
    })
  })

  it.each([
    ['no tools', { tools: [] }],
    ['a repeated tool', { tools: ['get_meals', 'get_meals'] }],
  ])('rejects %s', (_, body) => {
    expect(connectionToolsSchema.safeParse(body).success).toBe(false)
  })
})

describe('connection settings', () => {
  it('keeps the scope list the deployed web build reads', () => {
    const settings = {
      enabled: true,
      connections: [{ ...grant, scopes: ['mcp:get_meals', 'offline_access'] }],
    }
    expect(connectionSettingsSchema.parse(settings)).toEqual(settings)
  })

  it('reads the tools and whether the owner can change them', () => {
    const settings = { enabled: true, editable: false, connections: [access] }
    expect(connectionAccessSettingsSchema.parse(settings)).toEqual(settings)
  })

  it('rejects raw scopes in place of tools', () => {
    const { tools: _, ...rest } = access
    expect(connectionAccessSchema.safeParse({ ...rest, scopes: ['mcp:get_meals'] }).success).toBe(
      false,
    )
  })
})

describe('waitingChangesSchema', () => {
  const waiting = {
    id: '0b6f8a1e-2c3d-4e5f-9a8b-7c6d5e4f3a2b',
    grantId: grant.grantId,
    client: 'Claude',
    changes: { log_water: true },
    at: 1,
  }

  it('accepts the changes a page has not confirmed yet', () => {
    expect(waitingChangesSchema.parse([waiting])).toEqual([waiting])
  })

  it.each([
    ['no changes', { ...waiting, changes: {} }],
    ['an unknown client', { ...waiting, client: 'Gemini' }],
    ['no time', { ...waiting, at: undefined }],
    ['no id', { ...waiting, id: undefined }],
  ])('rejects %s', (_name, item) => {
    expect(waitingChangesSchema.safeParse([item]).success).toBe(false)
  })
})
