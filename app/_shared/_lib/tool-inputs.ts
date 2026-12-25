import { z } from 'zod'

const isTimeZone = (timeZone: string): boolean => {
  try {
    return Boolean(Temporal.Now.plainDateISO(timeZone))
  } catch {
    return false
  }
}

export const date = z.iso.date().describe('The day, as YYYY-MM-DD')
export const time = z.iso
  .time({ precision: -1 })
  .describe('The time there, as HH:MM in 24 hours. Leave it out if the user did not say it.')
export const timeZone = z
  .string()
  .refine(isTimeZone, 'Send an IANA time zone')
  .describe('The IANA time zone of the user, for example Europe/Paris')

export const READS = { destructiveHint: false, openWorldHint: false }
export const ADDS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}
export const CHANGES = { ...ADDS, destructiveHint: true }

export const Deleted = z.object({ deleted: z.boolean() })
export const DELETED = { deleted: true }
