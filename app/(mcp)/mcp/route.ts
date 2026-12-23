import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { registerWaterTools } from '../../(daily-log)/_lib/mcp/water-tools'
import { withOutsideAccess } from '../_lib/outside-access'

const MODULES = [registerWaterTools]

export async function POST(request: Request): Promise<Response> {
  return withOutsideAccess(request, (verified, access) =>
    createMcpHandler(() => {
      const server = new McpServer({ name: 'open-calorie-tracker', version: '1.0.0' })
      for (const registerTools of MODULES) registerTools(server, access)
      return server
    }).fetch(verified),
  )
}
