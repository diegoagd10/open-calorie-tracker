import { z } from 'zod'

export const RegisteredClient = z.object({
  client_id: z.string(),
  client_name: z.string().optional(),
  redirect_uris: z.string().array(),
  token_endpoint_auth_method: z.string().optional(),
})
