import { z } from 'zod'

export const ProtectedResource = z.object({
  resource: z.string(),
  authorization_servers: z.string().array(),
  scopes_supported: z.string().array(),
})
