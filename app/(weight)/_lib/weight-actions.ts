'use server'

import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { database } from '../../_shared/_lib/database'
import { ownerId } from '../../_shared/_lib/owner-id'
import { weighIn, weightGoal } from '../../_shared/_lib/schema'
import { Pounds } from '../../_shared/_lib/weigh-ins'
import { findWeight } from './weight'

export async function saveWeightGoal(
  today: string,
  startingWeight: number,
  goalWeight: number,
): Promise<'saved' | 'goal too high'> {
  const userId = await ownerId()
  const weight = Pounds.parse(startingWeight)
  const goal = { goalWeight: Pounds.parse(goalWeight) }
  if (goal.goalWeight >= weight) return 'goal too high'
  const [first] = (await findWeight(userId)).weighIns
  const db = await database()
  await db.batch([
    db
      .insert(weighIn)
      .values({ userId, date: first?.date ?? z.iso.date().parse(today), weight })
      .onConflictDoUpdate({
        target: [weighIn.userId, weighIn.date],
        set: { weight },
        setWhere: eq(weighIn.userId, userId),
      }),
    db
      .insert(weightGoal)
      .values({ userId, ...goal })
      .onConflictDoUpdate({
        target: weightGoal.userId,
        set: goal,
        setWhere: eq(weightGoal.userId, userId),
      }),
  ])
  return 'saved'
}
