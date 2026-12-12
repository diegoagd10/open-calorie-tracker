import type { CreateWaterEntryInput, WaterLogEntry } from '@open-calorie-tracker/shared'
import { type Outcome, sendRequest } from '@/components/requests'

const send = async (method: string, path: string, body?: unknown): Promise<Outcome> =>
  (await sendRequest(method, `/api/water-entries${path}`, body)).outcome

export const addWater = async (
  entry: CreateWaterEntryInput,
  onConfirmed: (saved: WaterLogEntry) => void,
): Promise<Outcome> => {
  const { outcome, response } = await sendRequest('POST', '/api/water-entries', entry)
  if (response !== undefined) {
    const saved = (await response.json().catch(() => undefined)) as WaterLogEntry | undefined
    if (saved !== undefined) onConfirmed(saved)
  }
  return outcome
}

export const updateWater = (id: number, amount: number) => send('PATCH', `/${id}`, { amount })

export const deleteWater = (id: number) => send('DELETE', `/${id}`)
