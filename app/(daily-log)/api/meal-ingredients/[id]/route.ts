import type { NextRequest } from 'next/server'
import {
  invalidInput,
  notFound,
  privateChange,
  readBody,
} from '../../../../_shared/_lib/private-route'
import type {
  deleteMealIngredientResponse,
  updateMealIngredientResponse,
} from '../../../_lib/api/client'
import { IngredientEdit, MealIngredient } from '../../../_lib/api/models'
import { itemId } from '../../../_lib/item-id'
import { removeIngredient, updateIngredient } from '../../../_lib/meals'

const NOT_FOUND = 'This ingredient does not exist'

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext<'/api/meal-ingredients/[id]'>,
): Promise<Response> {
  return privateChange<updateMealIngredientResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, IngredientEdit)
    if (refusal) return refusal
    if (!Object.keys(input).length)
      return invalidInput([{ field: 'body', detail: 'Send at least one change' }])
    const saved = await updateIngredient(userId, itemId((await params).id), input)
    return saved ? { status: 200, data: saved } : notFound(NOT_FOUND)
  }, MealIngredient)
}

export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext<'/api/meal-ingredients/[id]'>,
): Promise<Response> {
  return privateChange<deleteMealIngredientResponse>(async (userId) =>
    (await removeIngredient(userId, itemId((await params).id)))
      ? { status: 204, data: undefined }
      : notFound(NOT_FOUND),
  )
}
