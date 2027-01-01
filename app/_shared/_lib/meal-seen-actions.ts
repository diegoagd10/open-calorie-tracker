'use server'

import { z } from 'zod'
import { saveMealSeen } from './meal-seen'
import { ownerId } from './owner-id'

export async function markMealSeen(id: string): Promise<void> {
  await saveMealSeen(await ownerId(), z.uuid().parse(id))
}
