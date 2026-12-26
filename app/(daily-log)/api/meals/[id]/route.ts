import type { NextRequest } from 'next/server'
import {
  invalidInput,
  notFound,
  privateChange,
  readBody,
} from '../../../../_shared/_lib/private-route'
import type { deleteMealResponse, updateMealResponse } from '../../../_lib/api/client'
import { Meal, MealEdit } from '../../../_lib/api/models'
import { MEAL_NOT_FOUND, removeMeal, updateMeal } from '../../../_lib/meals'
import { readLoggedAt } from '../../../_lib/read-logged-at'

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext<'/api/meals/[id]'>,
): Promise<Response> {
  return privateChange<updateMealResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, MealEdit)
    if (refusal) return refusal
    if (!Object.keys(input).length)
      return invalidInput([{ field: 'body', detail: 'Send at least one change' }])
    const { loggedAt: time, ...edit } = input
    const { loggedAt, refusal: notBegun } = time === undefined ? {} : readLoggedAt(time)
    if (notBegun) return notBegun
    const saved = await updateMeal(userId, (await params).id, {
      ...edit,
      ...(loggedAt && { loggedAt }),
    })
    return saved ? { status: 200, data: saved } : notFound(MEAL_NOT_FOUND)
  }, Meal)
}

export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext<'/api/meals/[id]'>,
): Promise<Response> {
  return privateChange<deleteMealResponse>(async (userId) =>
    (await removeMeal(userId, (await params).id))
      ? { status: 204, data: undefined }
      : notFound(MEAL_NOT_FOUND),
  )
}
