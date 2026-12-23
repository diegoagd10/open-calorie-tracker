import { z } from 'zod'

const FoodResponse = z.strictObject({
  foods: z.strictObject({ name: z.string(), calories: z.number() }).array(),
})
export type FoodResponse = z.infer<typeof FoodResponse>
