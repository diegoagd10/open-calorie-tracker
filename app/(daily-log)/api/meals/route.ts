import type { NextRequest } from 'next/server'
import { invalidInput, privateChange, readBody } from '../../../_shared/_lib/private-route'
import type { logMealResponse } from '../../_lib/api/client'
import { Meal, NewMeal } from '../../_lib/api/models'
import { logMeal } from '../../_lib/meals'

export async function POST(request: NextRequest): Promise<Response> {
  return privateChange<logMealResponse>(async (userId) => {
    const { input, refusal } = await readBody(request, NewMeal)
    if (refusal) return refusal
    const saved = await logMeal(userId, input)
    return saved
      ? { status: 201, data: saved }
      : invalidInput([{ field: 'tap', detail: 'Send a known time zone and a day that has begun' }])
  }, Meal)
}
