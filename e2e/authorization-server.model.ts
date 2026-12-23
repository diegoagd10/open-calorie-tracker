import { z } from 'zod'

export const AuthorizationServer = z.object({
  issuer: z.string(),
  registration_endpoint: z.string().optional(),
  client_id_metadata_document_supported: z.boolean(),
  code_challenge_methods_supported: z.string().array(),
  token_endpoint_auth_methods_supported: z.string().array(),
})
