import type { Ingredient } from './api/models'
import type { IngredientRow } from './ingredient-row.model'

export const toIngredient = ({
  name,
  servingSize,
  quantity,
  calories,
  protein,
  carbohydrate,
  fat,
  fiber,
  sugar,
  sodium,
}: IngredientRow): Ingredient => ({
  name,
  servingSize,
  quantity,
  calories,
  protein,
  carbohydrate,
  fat,
  ...(fiber !== null && { fiber }),
  ...(sugar !== null && { sugar }),
  ...(sodium !== null && { sodium }),
})
