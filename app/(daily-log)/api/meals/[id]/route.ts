import type { NextRequest } from 'next/server'
import {
  invalidInput,
  notFound,
  privateChange,
  readBody,
} from '../../../../_shared/_lib/private-route'
import type { deleteMealResponse, updateMealResponse } from '../../../_lib/api/client'
import { Meal, MealEdit } from '../../../_lib/api/models'
import { removeMeal, updateMeal } from '../../../_lib/meals'

const NOT_FOUND = 'This meal does not exist'
const DAY_MS = 24 * 60 * 60 * 1000

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext<'/api/meals/[id]'>,
): Promise<Response> {
  return privateChange<updateMealResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, MealEdit)
    if (refusal) return refusal
    if (!Object.keys(input).length)
      return invalidInput([{ field: 'body', detail: 'Send at least one change' }])
    if (input.loggedAt !== undefined && new Date(input.loggedAt).getTime() > Date.now() + DAY_MS)
      return invalidInput([{ field: 'loggedAt', detail: 'Send a day that has begun' }])
    const saved = await updateMeal(userId, (await params).id, input)
    return saved ? { status: 200, data: saved } : notFound(NOT_FOUND)
  }, Meal)
}

export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext<'/api/meals/[id]'>,
): Promise<Response> {
  return privateChange<deleteMealResponse>(async (userId) =>
    (await removeMeal(userId, (await params).id))
      ? { status: 204, data: undefined }
      : notFound(NOT_FOUND),
  )
}
