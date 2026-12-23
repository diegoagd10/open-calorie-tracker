import { z } from 'zod'

export const AccountSession = z.object({ user: z.object({ id: z.string() }) })
