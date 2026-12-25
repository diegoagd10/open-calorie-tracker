import { z } from 'zod'

export const LoggedWater = z.object({ id: z.number(), amount: z.number() })
