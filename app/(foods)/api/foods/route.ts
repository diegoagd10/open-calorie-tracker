import type { MessageResponse } from '../../../_shared/_lib/message-response.model'
import { FoodResponse } from '../../_lib/food-response.model'
import { eq } from 'drizzle-orm'
import { currentSession } from '../../../_shared/_lib/current-session'
import { database } from '../../../_shared/_lib/database'
import { food } from '../../../_shared/_lib/schema'
import { FoodInput } from '../../_lib/food.model'

export async function GET(): Promise<Response> {
  const session = await currentSession()
  if (!session)
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  const db = await database()
  const rows = await db
    .select({ name: food.name, calories: food.calories })
    .from(food)
    .where(eq(food.userId, session.user.id))
    .orderBy(food.id)
  return Response.json(FoodResponse.parse({ foods: rows }) satisfies FoodResponse)
}

export async function POST(request: Request): Promise<Response> {
  const session = await currentSession()
  if (!session)
    return Response.json({ message: 'Sign in first' } satisfies MessageResponse, { status: 401 })
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return Response.json({ message: 'Expected JSON' } satisfies MessageResponse, { status: 415 })
  let input: FoodInput
  try {
    input = FoodInput.parse(await request.json())
  } catch {
    return Response.json({ message: 'Invalid food' } satisfies MessageResponse, { status: 400 })
  }
  input.name = input.name.trim()
  if (
    !input.name ||
    input.name.length > 100 ||
    !Number.isInteger(input.calories) ||
    input.calories < 0 ||
    input.calories > 100000
  )
    return Response.json({ message: 'Invalid food' } satisfies MessageResponse, { status: 400 })
  const db = await database()
  await db.insert(food).values({ ...input, userId: session.user.id })
  return Response.json(input satisfies FoodInput, { status: 201 })
}
