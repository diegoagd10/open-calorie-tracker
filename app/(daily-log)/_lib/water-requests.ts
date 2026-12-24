import { createWaterEntry, deleteWaterEntry, updateWaterEntry } from './api/client'
import { apiFailure } from '../../_shared/_lib/api-failure'
import type { NewWaterEntry, WaterEntry, WaterEntryEdit } from './api/models'

const REPLAYED = 'Idempotency-Replayed'

export const editWater = async (
  requestId: string,
  id: number,
  edit: WaterEntryEdit,
): Promise<WaterEntry> => {
  const answer = await updateWaterEntry(id, edit, { 'Idempotency-Key': requestId })
  if (answer.status !== 200) throw apiFailure(answer.data)
  return answer.headers.has(REPLAYED) ? editWater(crypto.randomUUID(), id, edit) : answer.data
}

export const addWater = async (requestId: string, drink: NewWaterEntry): Promise<WaterEntry> => {
  const answer = await createWaterEntry(drink, { 'Idempotency-Key': requestId })
  if (answer.status !== 201) throw apiFailure(answer.data)
  const { id, amount } = answer.data
  return amount === drink.amount && !answer.headers.has(REPLAYED)
    ? answer.data
    : editWater(crypto.randomUUID(), id, { amount: drink.amount })
}

export const deleteWater = async (requestId: string, id: number): Promise<void> => {
  const answer = await deleteWaterEntry(id, { 'Idempotency-Key': requestId })
  if (answer.status !== 204 && answer.status !== 404) throw apiFailure(answer.data)
}
