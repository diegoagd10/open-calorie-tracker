import { and, asc, desc, eq, gte, inArray, lt, notInArray } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { database } from '../../_shared/_lib/database'
import { meal, mealIngredient } from '../../_shared/_lib/schema'
import type {
  Ingredient,
  IngredientEdit,
  Meal,
  MealEdit,
  MealGroup,
  MealIngredient,
  NewMeal,
} from './api/models'
import type { MealSearch } from './meal-search.model'
import { tapTime } from './tap-time'
import { toIngredient } from './to-ingredient'

const MOST_REMEMBERED = 500

export const findMeals = async (
  userId: string,
  { start, end, ids }: MealSearch,
): Promise<Meal[]> => {
  const db = await database()
  const rows = await db
    .select()
    .from(meal)
    .innerJoin(mealIngredient, eq(mealIngredient.mealId, meal.id))
    .where(
      and(
        eq(meal.userId, userId),
        start && gte(meal.loggedAt, start),
        end && lt(meal.loggedAt, end),
        ids && inArray(meal.id, ids),
      ),
    )
    .orderBy(asc(meal.loggedAt), asc(meal.id), asc(mealIngredient.id))
  const meals = new Map<string, Meal>()
  for (const { meal: found, meal_ingredient: ingredient } of rows) {
    const { id, name, loggedAt, isNew } = found
    const known = meals.get(id) ?? {
      id,
      name,
      loggedAt: loggedAt.toISOString(),
      isNew,
      ingredients: [],
    }
    known.ingredients.push({ id: ingredient.id, ...toIngredient(ingredient) })
    meals.set(id, known)
  }
  return [...meals.values()]
}

export const findMeal = async (userId: string, id: string): Promise<Meal | undefined> =>
  (await findMeals(userId, { ids: [id] }))[0]

export const findFoodsEatenBefore = async (userId: string): Promise<Ingredient[]> => {
  const db = await database()
  const rows = await db
    .select()
    .from(mealIngredient)
    .where(eq(mealIngredient.userId, userId))
    .orderBy(desc(mealIngredient.id))
    .limit(MOST_REMEMBERED)
  const latest = new Map<string, Ingredient>()
  for (const row of rows) {
    const food = toIngredient(row)
    const name = food.name.toLowerCase()
    if (!latest.has(name)) latest.set(name, food)
  }
  return [...latest.values()]
}

export const logMeal = async (
  userId: string,
  { id, name, ingredients, tap }: NewMeal,
): Promise<Meal | undefined> => {
  const loggedAt = tapTime(tap)
  if (!loggedAt) return undefined
  const saved = await findMeal(userId, id)
  if (saved) return saved
  const db = await database()
  try {
    await db.batch([
      db.insert(meal).values({ id, userId, name, loggedAt }),
      db
        .insert(mealIngredient)
        .values(ingredients.map((ingredient) => ({ ...ingredient, mealId: id, userId }))),
    ])
  } catch (failure) {
    const savedMeanwhile = await findMeal(userId, id)
    if (!savedMeanwhile) throw failure
    return savedMeanwhile
  }
  return findMeal(userId, id)
}

export const removeEmptyMeals = (
  db: Awaited<ReturnType<typeof database>>,
  userId: string,
): BatchItem<'sqlite'> => {
  const inUse = db
    .select({ id: mealIngredient.mealId })
    .from(mealIngredient)
    .where(eq(mealIngredient.userId, userId))
  return db.delete(meal).where(and(eq(meal.userId, userId), notInArray(meal.id, inUse)))
}

export const arrangeMeals = async (
  userId: string,
  groups: MealGroup[],
): Promise<Meal[] | undefined> => {
  const db = await database()
  const ids = groups.flatMap(({ ingredientIds }) => ingredientIds)
  const found = await db
    .select({ id: mealIngredient.id })
    .from(mealIngredient)
    .where(and(eq(mealIngredient.userId, userId), inArray(mealIngredient.id, ids)))
  if (found.length < ids.length) return undefined
  await db.batch([
    db
      .insert(meal)
      .values(
        groups.map(({ id, name, loggedAt }) => ({
          id,
          userId,
          name,
          loggedAt: new Date(loggedAt),
        })),
      )
      .onConflictDoNothing(),
    ...groups.flatMap(({ id, name, loggedAt, ingredientIds }) => [
      db
        .update(meal)
        .set({ name, loggedAt: new Date(loggedAt) })
        .where(and(eq(meal.userId, userId), eq(meal.id, id))),
      db
        .update(mealIngredient)
        .set({ mealId: id })
        .where(and(eq(mealIngredient.userId, userId), inArray(mealIngredient.id, ingredientIds))),
    ]),
    removeEmptyMeals(db, userId),
  ])
  return findMeals(userId, { ids: groups.map(({ id }) => id) })
}

export const updateMeal = async (
  userId: string,
  id: string,
  { loggedAt, ...edit }: MealEdit,
): Promise<Meal | undefined> => {
  const db = await database()
  await db
    .update(meal)
    .set({ ...edit, ...(loggedAt !== undefined && { loggedAt: new Date(loggedAt) }) })
    .where(and(eq(meal.userId, userId), eq(meal.id, id)))
  return findMeal(userId, id)
}

export const removeMeal = async (userId: string, id: string): Promise<boolean> => {
  const db = await database()
  const removed = await db
    .delete(meal)
    .where(and(eq(meal.userId, userId), eq(meal.id, id)))
    .returning({ id: meal.id })
  return removed.length > 0
}

export const updateIngredient = async (
  userId: string,
  id: number,
  edit: IngredientEdit,
): Promise<MealIngredient | undefined> => {
  const db = await database()
  const [updated] = await db
    .update(mealIngredient)
    .set(edit)
    .where(and(eq(mealIngredient.userId, userId), eq(mealIngredient.id, id)))
    .returning()
  return updated && { id: updated.id, ...toIngredient(updated) }
}

export const removeIngredient = async (userId: string, id: number): Promise<boolean> => {
  const db = await database()
  const [removed] = await db.batch([
    db
      .delete(mealIngredient)
      .where(and(eq(mealIngredient.userId, userId), eq(mealIngredient.id, id)))
      .returning({ id: mealIngredient.id }),
    removeEmptyMeals(db, userId),
  ])
  return removed.length > 0
}
