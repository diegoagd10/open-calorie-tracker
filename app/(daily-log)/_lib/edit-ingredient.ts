import type { IngredientEdit, MealIngredient } from './api/models'
import { toIngredient } from './to-ingredient'

export const editIngredient = (
  ingredient: MealIngredient,
  edit: IngredientEdit,
): MealIngredient => {
  const {
    name = ingredient.name,
    servingSize = ingredient.servingSize,
    quantity = ingredient.quantity,
    calories = ingredient.calories,
    protein = ingredient.protein,
    carbohydrate = ingredient.carbohydrate,
    fat = ingredient.fat,
    fiber = ingredient.fiber ?? null,
    sugar = ingredient.sugar ?? null,
    sodium = ingredient.sodium ?? null,
  } = edit
  const facts = { name, servingSize, quantity, calories, protein, carbohydrate, fat }
  return { id: ingredient.id, ...toIngredient({ ...facts, fiber, sugar, sodium }) }
}
