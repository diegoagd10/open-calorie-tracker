import { z } from 'zod'

export const Credential = z.strictObject({
  credentialId: z.string(),
  isResidentCredential: z.boolean(),
  rpId: z.string().exactOptional(),
  privateKey: z.string(),
  userHandle: z.string().exactOptional(),
  signCount: z.number(),
  largeBlob: z.string().exactOptional(),
  backupEligibility: z.boolean().exactOptional(),
  backupState: z.boolean().exactOptional(),
  userName: z.string().exactOptional(),
  userDisplayName: z.string().exactOptional(),
  cmtgKeys: z.string().array().exactOptional(),
  activeCmtgKeyIndex: z.number().exactOptional(),
  generateCmtgKeyOnNextOperation: z.boolean().exactOptional(),
})

export type Credential = z.infer<typeof Credential>
