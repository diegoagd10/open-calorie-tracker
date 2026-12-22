import { z } from 'zod'

export const Message = z.strictObject({ message: z.string() })
