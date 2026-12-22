import { z } from 'zod'

export const ClientData = z.strictObject({
  type: z.string(),
  challenge: z.string(),
  origin: z.string(),
  crossOrigin: z.boolean().exactOptional(),
  topOrigin: z.string().exactOptional(),
  other_keys_can_be_added_here: z.string().exactOptional(),
})
