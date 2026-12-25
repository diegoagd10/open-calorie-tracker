import { z } from 'zod'

export const KnownFoods = z.object({
  recipes: z
    .object({
      id: z.string(),
      name: z.string(),
      totals: z.object({ calories: z.number() }),
    })
    .array(),
  ingredients: z.object({ name: z.string(), calories: z.number() }).array(),
})

export type KnownFoods = z.infer<typeof KnownFoods>
