import { apiFailure } from '../../_shared/_lib/api-failure'
import {
  arrangeMeals,
  deleteMeal,
  deleteMealIngredient,
  logMeal,
  updateMeal,
  updateMealIngredient,
} from './api/client'
import type { IngredientEdit, MealGroup, NewMeal } from './api/models'
import type { PendingFood } from './pending-food.model'

const REPLAYED = 'Idempotency-Replayed'

const addMeal = async (requestId: string, meal: NewMeal): Promise<void> => {
  const answer = await logMeal(meal, { 'Idempotency-Key': requestId })
  if (answer.status !== 201) throw apiFailure(answer.data)
  if (answer.headers.has(REPLAYED)) await addMeal(crypto.randomUUID(), meal)
}

const arrange = async (requestId: string, meals: MealGroup[]): Promise<void> => {
  const answer = await arrangeMeals({ meals }, { 'Idempotency-Key': requestId })
  if (answer.status !== 200) throw apiFailure(answer.data)
  if (answer.headers.has(REPLAYED)) await arrange(crypto.randomUUID(), meals)
}

export const markMealSeen = async (id: string): Promise<void> => {
  const answer = await updateMeal(id, { isNew: false }, { 'Idempotency-Key': crypto.randomUUID() })
  if (answer.status !== 200 && answer.status !== 404) throw apiFailure(answer.data)
}

export const editIngredient = async (
  requestId: string,
  id: number,
  edit: IngredientEdit,
): Promise<void> => {
  const answer = await updateMealIngredient(id, edit, { 'Idempotency-Key': requestId })
  if (answer.status !== 200) throw apiFailure(answer.data)
  if (answer.headers.has(REPLAYED)) await editIngredient(crypto.randomUUID(), id, edit)
}

export const sendFood = async ({
  requestId,
  newMeal,
  arrangement,
  deletedMeal,
  deletedIngredient,
}: PendingFood): Promise<void> => {
  if (newMeal) return addMeal(requestId, newMeal)
  if (arrangement) return arrange(requestId, arrangement.after)
  const headers = { 'Idempotency-Key': requestId }
  const answer =
    deletedMeal === undefined
      ? await deleteMealIngredient(deletedIngredient ?? 0, headers)
      : await deleteMeal(deletedMeal, headers)
  if (answer.status !== 204 && answer.status !== 404) throw apiFailure(answer.data)
}
