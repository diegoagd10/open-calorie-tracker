import { expect, it } from 'vite-plus/test'
import { MCP_OPERATIONS, MCP_PERMISSIONS } from './mcp'

it('#11 gives each tool its own switch in the Settings matrix', () => {
  const cells = MCP_OPERATIONS.map((tool) => {
    const { group, action } = MCP_PERMISSIONS[tool]
    return `${group}: ${action}`
  })
  expect(new Set(cells).size).toBe(MCP_OPERATIONS.length)
})
