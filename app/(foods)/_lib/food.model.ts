import { z } from 'zod'

export const FoodInput = z.strictObject({ name: z.string(), calories: z.number() })
export type FoodInput = z.infer<typeof FoodInput>
