import { eq } from 'drizzle-orm'
import { currentSession } from '../../../_shared/_lib/current-session'
import { database } from '../../../_shared/_lib/database'
import { food } from '../../../_shared/_lib/schema'
import { FoodInput } from '../../_lib/food.model'

export async function GET(): Promise<Response> {
  const session = await currentSession()
  if (!session) return Response.json({ message: 'Sign in first' }, { status: 401 })
  const db = await database()
  const rows = await db
    .select({ name: food.name, calories: food.calories })
    .from(food)
    .where(eq(food.userId, session.user.id))
    .orderBy(food.id)
  return Response.json(rows)
}

export async function POST(request: Request): Promise<Response> {
  const session = await currentSession()
  if (!session) return Response.json({ message: 'Sign in first' }, { status: 401 })
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return Response.json({ message: 'Expected JSON' }, { status: 415 })
  const input = FoodInput.safeParse(await request.json().catch(() => null))
  if (!input.success) return Response.json({ message: 'Invalid food' }, { status: 400 })
  const db = await database()
  await db.insert(food).values({ ...input.data, userId: session.user.id })
  return Response.json(input.data, { status: 201 })
}
