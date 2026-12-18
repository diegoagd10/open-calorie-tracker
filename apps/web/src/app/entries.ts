'use server'

import {
  type ServingSize,
  type WaterLogEntry,
  createFoodEntrySchema,
  createWaterEntrySchema,
  servingSizeSchema,
  updateFoodEntrySchema,
  waterEntrySchema,
} from '@open-calorie-tracker/shared'
import { createFoodEntry, deleteFoodEntry, updateFoodEntry } from '@/clients/food-entries'
import { createServingSize } from '@/clients/serving-sizes'
import { createWaterEntry, deleteWaterEntry, updateWaterEntry } from '@/clients/water-entries'
import { type SaveResult, positiveId, saveAction } from '@/lib/save-action'

const CREATE_REFUSALS = { 404: 'gone', 410: 'deleted' } as const
const CHANGE_REFUSALS = { 404: 'gone' } as const

const withId = <T>(id: unknown, input: { success: true; data: T } | { success: false }) => {
  const parsedId = positiveId(id)
  return parsedId.success && input.success
    ? ({ success: true, data: { id: parsedId.data, input: input.data } } as const)
    : ({ success: false } as const)
}

export async function addServingSize(input: unknown): Promise<SaveResult<ServingSize, 'gone'>> {
  return saveAction(servingSizeSchema.safeParse(input), createServingSize, { 404: 'gone' })
}

export async function logFood(entry: unknown): Promise<SaveResult<unknown, 'gone' | 'deleted'>> {
  return saveAction(createFoodEntrySchema.safeParse(entry), createFoodEntry, CREATE_REFUSALS)
}

export async function changeFood(
  id: unknown,
  entry: unknown,
): Promise<SaveResult<unknown, 'gone'>> {
  return saveAction(
    withId(id, updateFoodEntrySchema.safeParse(entry)),
    ({ id: entryId, input }, token) => updateFoodEntry(entryId, input, token),
    CHANGE_REFUSALS,
  )
}

export async function removeFood(id: unknown): Promise<SaveResult<undefined, 'gone'>> {
  return saveAction(positiveId(id), deleteFoodEntry, CHANGE_REFUSALS)
}

export async function logWater(
  entry: unknown,
): Promise<SaveResult<WaterLogEntry, 'gone' | 'deleted'>> {
  return saveAction(createWaterEntrySchema.safeParse(entry), createWaterEntry, CREATE_REFUSALS)
}

export async function changeWater(
  id: unknown,
  amount: unknown,
): Promise<SaveResult<unknown, 'gone'>> {
  return saveAction(
    withId(id, waterEntrySchema.safeParse({ amount })),
    ({ id: entryId, input }, token) => updateWaterEntry(entryId, input, token),
    CHANGE_REFUSALS,
  )
}

export async function removeWater(id: unknown): Promise<SaveResult<undefined, 'gone'>> {
  return saveAction(positiveId(id), deleteWaterEntry, CHANGE_REFUSALS)
}
