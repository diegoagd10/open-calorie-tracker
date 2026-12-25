import type { mealIngredient } from '../../_shared/_lib/schema'

export type IngredientRow = Omit<typeof mealIngredient.$inferSelect, 'id' | 'mealId' | 'userId'>
