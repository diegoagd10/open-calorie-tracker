import { createHash } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { database } from '../../_shared/_lib/database'
import { meal, mealIngredient } from '../../_shared/_lib/schema'
import { ToolRefusal } from '../../_shared/_lib/tool-refusal'
import type { Meal } from './api/models'
import type { ChangeRequest, MealChange, PlannedChange } from './meal-changes.model'
import { mealsAfter } from './meals-after'
import { findMeals, removeEmptyMeals } from './meals'
import { momentOf } from './moment'

export const stateOf = (meals: Meal[]): string => {
  const facts = meals
    .toSorted((one, other) => one.id.localeCompare(other.id))
    .map(({ id, name, loggedAt, ingredients }) => [
      id,
      name,
      loggedAt,
      ingredients.map((one) => [
        one.name,
        one.servingSize,
        one.quantity,
        one.calories,
        one.protein,
        one.carbohydrate,
        one.fat,
        one.fiber,
        one.sugar,
        one.sodium,
      ]),
    ])
  return createHash('sha256').update(JSON.stringify(facts)).digest('base64url')
}

export const planMealChange = async (
  userId: string,
  request: ChangeRequest,
  timeZone: string,
): Promise<PlannedChange> => {
  const moved = request.groupedMeals.flatMap(({ ingredientIds }) => ingredientIds)
  if (new Set(moved).size < moved.length)
    throw new ToolRefusal('An ingredient can only be in one meal')
  const targets = [
    ...request.changedMeals.map(({ mealId }) => `change ${mealId}`),
    ...request.changedIngredients.map(({ ingredientId }) => `ingredient ${ingredientId}`),
    ...request.groupedMeals.flatMap(({ mealId }) =>
      mealId === undefined ? [] : [`group ${mealId}`],
    ),
  ]
  if (new Set(targets).size < targets.length)
    throw new ToolRefusal('Send only one change for each meal and each ingredient')
  const mealIds = [
    ...request.newIngredients.map(({ mealId }) => mealId),
    ...request.changedMeals.map(({ mealId }) => mealId),
    ...request.groupedMeals.map(({ mealId }) => mealId).filter((id) => id !== undefined),
    ...request.deletedMeals,
  ]
  const ingredientIds = [
    ...request.changedIngredients.map(({ ingredientId }) => ingredientId),
    ...moved,
    ...request.deletedIngredients,
  ]
  const db = await database()
  const homes = await db
    .select({ id: mealIngredient.mealId })
    .from(mealIngredient)
    .where(and(eq(mealIngredient.userId, userId), inArray(mealIngredient.id, ingredientIds)))
  const before = await findMeals(userId, { ids: [...mealIds, ...homes.map(({ id }) => id)] })
  const known = new Set(before.map(({ id }) => id))
  const inside = new Set(before.flatMap(({ ingredients }) => ingredients.map(({ id }) => id)))
  if (mealIds.some((id) => !known.has(id)) || ingredientIds.some((id) => !inside.has(id)))
    throw new ToolRefusal(
      'One of these meals or ingredients does not exist. Look again with get_meals.',
    )
  const change = {
    ...request,
    newMeals: request.newMeals.map(({ name = null, date, time, ingredients }) => ({
      id: crypto.randomUUID(),
      name,
      loggedAt: momentOf({ timeZone, date, time }).toISOString(),
      ingredients,
    })),
    changedMeals: request.changedMeals.map(({ mealId, name, date, time }) => ({
      mealId,
      name,
      loggedAt:
        date === undefined && time === undefined
          ? undefined
          : momentOf(
              { timeZone, date, time },
              before.find(({ id }) => id === mealId)?.loggedAt,
            ).toISOString(),
    })),
    groupedMeals: request.groupedMeals.map(({ mealId, name, ingredientIds: ids }) => {
      const own = before.find(({ id }) => id === mealId)
      const first = before.find(({ ingredients }) => ingredients.some(({ id }) => ids.includes(id)))
      return {
        id: mealId ?? crypto.randomUUID(),
        name: name ?? own?.name ?? null,
        loggedAt: (own ?? first)?.loggedAt ?? new Date().toISOString(),
        ingredientIds: ids,
      }
    }),
  }
  return { change, before, after: mealsAfter(before, change) }
}

export const saveMealChange = async (userId: string, change: MealChange): Promise<void> => {
  const db = await database()
  const added = [
    ...change.newIngredients,
    ...change.newMeals.flatMap(({ id, ingredients }) =>
      ingredients.map((ingredient) => ({ mealId: id, ingredient })),
    ),
  ].map(({ mealId, ingredient }) => ({ ...ingredient, mealId, userId }))
  await db.batch([
    db
      .delete(mealIngredient)
      .where(
        and(
          eq(mealIngredient.userId, userId),
          inArray(mealIngredient.id, change.deletedIngredients),
        ),
      ),
    ...change.newMeals.map(({ id, name, loggedAt }) =>
      db.insert(meal).values({ id, userId, name, loggedAt: new Date(loggedAt), isNew: true }),
    ),
    ...(added.length ? [db.insert(mealIngredient).values(added)] : []),
    ...change.groupedMeals.flatMap(({ id, name, loggedAt, ingredientIds }) => [
      db
        .insert(meal)
        .values({ id, userId, name, loggedAt: new Date(loggedAt) })
        .onConflictDoNothing(),
      db
        .update(meal)
        .set({ name, loggedAt: new Date(loggedAt) })
        .where(and(eq(meal.userId, userId), eq(meal.id, id))),
      db
        .update(mealIngredient)
        .set({ mealId: id })
        .where(and(eq(mealIngredient.userId, userId), inArray(mealIngredient.id, ingredientIds))),
    ]),
    ...change.changedMeals
      .filter(({ name, loggedAt }) => name !== undefined || loggedAt !== undefined)
      .map(({ mealId, name, loggedAt }) =>
        db
          .update(meal)
          .set({
            ...(name !== undefined && { name }),
            ...(loggedAt !== undefined && { loggedAt: new Date(loggedAt) }),
          })
          .where(and(eq(meal.userId, userId), eq(meal.id, mealId))),
      ),
    ...change.changedIngredients.map(({ ingredientId, edit }) =>
      db
        .update(mealIngredient)
        .set(edit)
        .where(and(eq(mealIngredient.userId, userId), eq(mealIngredient.id, ingredientId))),
    ),
    db.delete(meal).where(and(eq(meal.userId, userId), inArray(meal.id, change.deletedMeals))),
    removeEmptyMeals(db, userId),
  ])
}
