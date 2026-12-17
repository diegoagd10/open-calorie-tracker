import { describe, expect, it } from 'vite-plus/test'
import {
  connectionSettingsSchema,
  connectionSummarySchema,
  connectionToolsSchema,
} from './connections'
import { MCP_OPERATIONS } from './mcp'

const summary = {
  grantId: '6f1b2a7e-3c4d-4e5f-8a9b-0c1d2e3f4a5b',
  client: 'Claude',
  tools: ['get_meals', 'log_water'],
  offline: true,
  approvedAt: '2026-12-17T18:32:08.191Z',
  expiresAt: null,
}

describe('connectionToolsSchema', () => {
  it('accepts every tool in the catalog', () => {
    expect(connectionToolsSchema.parse({ tools: MCP_OPERATIONS })).toEqual({
      tools: MCP_OPERATIONS,
    })
  })

  it.each([
    ['no tools', { tools: [] }],
    ['an unknown tool', { tools: ['get_meals', 'drop_tables'] }],
    ['a repeated tool', { tools: ['get_meals', 'get_meals'] }],
    ['an extra field', { tools: ['get_meals'], scopes: ['mcp:get_meals'] }],
  ])('rejects %s', (_, body) => {
    expect(connectionToolsSchema.safeParse(body).success).toBe(false)
  })
})

describe('connectionSettingsSchema', () => {
  it('reads the settings the API returns', () => {
    const settings = { enabled: true, editable: false, connections: [summary] }
    expect(connectionSettingsSchema.parse(settings)).toEqual(settings)
  })

  it('rejects a summary with raw scopes instead of tools', () => {
    const { tools: _, ...rest } = summary
    expect(connectionSummarySchema.safeParse({ ...rest, scopes: ['mcp:get_meals'] }).success).toBe(
      false,
    )
  })
})
