import { createWaterEntry, deleteWaterEntry, updateWaterEntry } from './api/client'
import { apiFailure } from '../../_shared/_lib/api-failure'
import type { WaterEntry } from './api/models'

export const editWater = async (
  requestId: string,
  id: number,
  amount: number,
): Promise<WaterEntry> => {
  const answer = await updateWaterEntry(id, { amount }, { 'Idempotency-Key': requestId })
  if (answer.status !== 200) throw apiFailure(answer.data)
  return answer.data.amount === amount ? answer.data : editWater(crypto.randomUUID(), id, amount)
}

export const addWater = async (requestId: string, amount: number): Promise<WaterEntry> => {
  const answer = await createWaterEntry({ amount }, { 'Idempotency-Key': requestId })
  if (answer.status !== 201) throw apiFailure(answer.data)
  return answer.data.amount === amount
    ? answer.data
    : editWater(crypto.randomUUID(), answer.data.id, amount)
}

export const deleteWater = async (requestId: string, id: number): Promise<void> => {
  const answer = await deleteWaterEntry(id, { 'Idempotency-Key': requestId })
  if (answer.status !== 204 && answer.status !== 404) throw apiFailure(answer.data)
}
