import { z } from 'zod'

export const Meal = z.strictObject({
  id: z.string(),
  name: z.string().nullable(),
  loggedAt: z.string(),
  isNew: z.boolean(),
  ingredients: z
    .strictObject({
      id: z.number(),
      name: z.string(),
      servingSize: z.string(),
      quantity: z.number(),
      calories: z.number(),
      protein: z.number(),
      carbohydrate: z.number(),
      fat: z.number(),
      fiber: z.number().optional(),
      sugar: z.number().optional(),
      sodium: z.number().optional(),
    })
    .array(),
})

export type Meal = z.infer<typeof Meal>
