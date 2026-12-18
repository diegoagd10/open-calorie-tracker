'use server'

import { type WeightEntry, weightLogSchema } from '@open-calorie-tracker/shared'
import { createWeightEntry } from '@/clients/weight-entries'
import { type SaveResult, saveAction } from '@/lib/save-action'

export async function logWeight(input: unknown): Promise<SaveResult<WeightEntry>> {
  return saveAction(weightLogSchema.safeParse(input), createWeightEntry)
}
