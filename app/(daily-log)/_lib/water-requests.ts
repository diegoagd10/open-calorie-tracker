import { createWaterEntry, deleteWaterEntry, updateWaterEntry } from './api/client'
import { apiFailure } from '../../_shared/_lib/api-failure'
import type { Tap, WaterEntry } from './api/models'

const saysNow = (entry: WaterEntry, headers: Headers, amount: number): boolean =>
  entry.amount === amount && !headers.has('Idempotency-Replayed')

export const editWater = async (
  requestId: string,
  id: number,
  amount: number,
): Promise<WaterEntry> => {
  const answer = await updateWaterEntry(id, { amount }, { 'Idempotency-Key': requestId })
  if (answer.status !== 200) throw apiFailure(answer.data)
  return saysNow(answer.data, answer.headers, amount)
    ? answer.data
    : editWater(crypto.randomUUID(), id, amount)
}

export const addWater = async (
  requestId: string,
  amount: number,
  tap: Tap,
): Promise<WaterEntry> => {
  const answer = await createWaterEntry({ amount, tap }, { 'Idempotency-Key': requestId })
  if (answer.status !== 201) throw apiFailure(answer.data)
  return saysNow(answer.data, answer.headers, amount)
    ? answer.data
    : editWater(crypto.randomUUID(), answer.data.id, amount)
}

export const deleteWater = async (requestId: string, id: number): Promise<void> => {
  const answer = await deleteWaterEntry(id, { 'Idempotency-Key': requestId })
  if (answer.status !== 204 && answer.status !== 404) throw apiFailure(answer.data)
}
