import { and, asc, eq } from 'drizzle-orm'
import { database } from './database'
import { mealIngredient, recipe, recipeIngredient } from './schema'

export const saveRecipe = async (
  userId: string,
  mealId: string,
  name: string,
): Promise<string | undefined> => {
  const db = await database()
  const ingredients = await db
    .select()
    .from(mealIngredient)
    .where(and(eq(mealIngredient.userId, userId), eq(mealIngredient.mealId, mealId)))
    .orderBy(asc(mealIngredient.id))
  if (!ingredients.length) return undefined
  const id = crypto.randomUUID()
  await db.batch([
    db.delete(recipe).where(and(eq(recipe.userId, userId), eq(recipe.name, name))),
    db.insert(recipe).values({ id, userId, name }),
    db.insert(recipeIngredient).values(
      ingredients.map(({ id: _id, mealId: _mealId, userId: _userId, ...ingredient }, position) => ({
        ...ingredient,
        recipeId: id,
        position,
      })),
    ),
  ])
  return id
}

export const removeRecipe = async (userId: string, id: string): Promise<boolean> => {
  const db = await database()
  const removed = await db
    .delete(recipe)
    .where(and(eq(recipe.userId, userId), eq(recipe.id, id)))
    .returning({ id: recipe.id })
  return removed.length > 0
}
