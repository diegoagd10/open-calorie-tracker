import { asc, eq } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { recipe, recipeIngredient } from '../../_shared/_lib/schema'
import type { Recipe } from './recipe.model'
import { toIngredient } from './to-ingredient'

export const findRecipes = async (userId: string): Promise<Recipe[]> => {
  const db = await database()
  const rows = await db
    .select()
    .from(recipe)
    .innerJoin(recipeIngredient, eq(recipeIngredient.recipeId, recipe.id))
    .where(eq(recipe.userId, userId))
    .orderBy(asc(recipe.name), asc(recipeIngredient.position))
  const recipes = new Map<string, Recipe>()
  for (const { recipe: found, recipe_ingredient: ingredient } of rows) {
    const known = recipes.get(found.id) ?? { id: found.id, name: found.name, ingredients: [] }
    known.ingredients.push(toIngredient(ingredient))
    recipes.set(found.id, known)
  }
  return [...recipes.values()]
}
