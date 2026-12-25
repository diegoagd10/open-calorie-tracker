'use server'

import { z } from 'zod'
import { ownerId } from './owner-id'
import { Pounds, saveWeighIn } from './weigh-ins'

export async function logWeighIn(date: string, weight: number): Promise<void> {
  await saveWeighIn(await ownerId(), z.iso.date().parse(date), Pounds.parse(weight))
}
