import { z } from 'zod'

export const PendingFood = z.strictObject({
  requestId: z.string(),
  name: z.string(),
  undoUntil: z.number(),
  sent: z.boolean(),
  failed: z.boolean(),
  newMeal: z
    .strictObject({
      id: z.string(),
      name: z.string().optional(),
      ingredients: z
        .strictObject({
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
      tap: z.strictObject({ at: z.string(), date: z.string(), timeZone: z.string() }),
    })
    .optional(),
  arrangement: z
    .strictObject({
      done: z.string().optional(),
      before: z
        .strictObject({
          id: z.string(),
          name: z.string().nullable(),
          loggedAt: z.string(),
          ingredientIds: z.number().array(),
        })
        .array(),
      after: z
        .strictObject({
          id: z.string(),
          name: z.string().nullable(),
          loggedAt: z.string(),
          ingredientIds: z.number().array(),
        })
        .array(),
    })
    .optional(),
  deletedMeal: z.string().optional(),
  deletedIngredient: z.number().optional(),
})

export type PendingFood = z.infer<typeof PendingFood>
