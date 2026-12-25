import { z } from 'zod'

export const MealDay = z.object({
  meals: z
    .object({
      id: z.string(),
      name: z.string().nullable(),
      date: z.string(),
      time: z.string(),
      isNew: z.boolean(),
      ingredients: z.object({ id: z.number(), name: z.string(), calories: z.number() }).array(),
    })
    .array(),
})

export type MealDay = z.infer<typeof MealDay>
