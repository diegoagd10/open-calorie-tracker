import { z } from 'zod'

export const FoodPreview = z.strictObject({
  preview: z.strictObject({
    id: z.string(),
    expiresAt: z.string(),
    mealIds: z.string().array(),
    before: z.string(),
    after: z.string(),
    signature: z.string(),
  }),
  change: z.strictObject({
    newMeals: z
      .strictObject({
        id: z.string(),
        name: z.string().nullable(),
        loggedAt: z.string(),
        ingredients: z
          .strictObject({
            name: z.string(),
            servingSize: z.string(),
            quantity: z.number(),
            calories: z.number(),
            protein: z.number(),
            carbohydrate: z.number(),
            fat: z.number(),
          })
          .array(),
      })
      .array(),
    newIngredients: z
      .strictObject({
        mealId: z.string(),
        ingredient: z.strictObject({
          name: z.string(),
          servingSize: z.string(),
          quantity: z.number(),
          calories: z.number(),
          protein: z.number(),
          carbohydrate: z.number(),
          fat: z.number(),
        }),
      })
      .array(),
    changedMeals: z
      .strictObject({
        mealId: z.string(),
        name: z.string().optional(),
        loggedAt: z.string().optional(),
      })
      .array(),
    changedIngredients: z
      .strictObject({
        ingredientId: z.number(),
        edit: z.strictObject({ calories: z.number().optional() }),
      })
      .array(),
    groupedMeals: z
      .strictObject({
        id: z.string(),
        name: z.string().nullable(),
        loggedAt: z.string(),
        ingredientIds: z.number().array(),
      })
      .array(),
    deletedMeals: z.string().array(),
    deletedIngredients: z.number().array(),
  }),
  saveWith: z.string(),
  before: z.object({ name: z.string().nullable(), date: z.string(), time: z.string() }).array(),
  after: z
    .object({
      name: z.string().nullable(),
      date: z.string(),
      time: z.string(),
      ingredients: z.object({ name: z.string(), calories: z.number() }).array(),
      totals: z.object({ calories: z.number() }),
    })
    .array(),
  days: z
    .strictObject({
      date: z.string(),
      before: z.number(),
      after: z.number(),
      goal: z.strictObject({ type: z.string(), amount: z.number() }).nullable(),
    })
    .array(),
})

export type FoodPreview = z.infer<typeof FoodPreview>
