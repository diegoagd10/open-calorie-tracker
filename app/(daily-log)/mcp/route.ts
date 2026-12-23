import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { withOutsideAccess } from '../../_shared/_lib/outside-access'
import { registerWaterTools } from '../_lib/water-tools'

export async function POST(request: Request): Promise<Response> {
  return withOutsideAccess(request, (verified, access) =>
    createMcpHandler(() => {
      const server = new McpServer({ name: 'open-calorie-tracker', version: '1.0.0' })
      registerWaterTools(server, access)
      return server
    }).fetch(verified),
  )
}
