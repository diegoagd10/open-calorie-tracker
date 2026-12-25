import type { Day } from '../../_shared/_lib/day.model'
import type { NewMeal } from './api/models'
import type { Recipe } from './recipe.model'

export const mealFrom = ({ name, ingredients }: Omit<Recipe, 'id'>, day: Day): NewMeal => ({
  id: crypto.randomUUID(),
  ...(ingredients.length > 1 && { name }),
  ingredients,
  tap: { at: new Date().toISOString(), ...day },
})
