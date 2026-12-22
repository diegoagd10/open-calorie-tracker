import { z } from 'zod'

export const PasskeyRequest = z.strictObject({
  response: z.strictObject({
    id: z.string(),
    rawId: z.string(),
    type: z.string(),
    authenticatorAttachment: z.string().exactOptional(),
    response: z.strictObject({
      clientDataJSON: z.string(),
      authenticatorData: z.string().exactOptional(),
      attestationObject: z.string().exactOptional(),
      publicKey: z.string().exactOptional(),
      publicKeyAlgorithm: z.number().exactOptional(),
      transports: z.string().array().exactOptional(),
      signature: z.string().exactOptional(),
      userHandle: z.string().nullable().exactOptional(),
    }),
  }),
  name: z.string().exactOptional(),
  createSession: z.boolean().exactOptional(),
})
