import type { CreateWaterEntryInput, WaterLogEntry } from '@open-calorie-tracker/shared'
import { changeWater, logWater } from '@/app/entries'
import { outcomeOf } from '@/components/entry-outcome'
import { type Outcome, logInAgain } from '@/components/requests'

export const addWater = async (
  entry: CreateWaterEntryInput,
  onConfirmed: (saved: WaterLogEntry) => void,
): Promise<Outcome> => {
  const { outcome, value } = await outcomeOf(() => logWater(entry))
  if (value !== undefined) onConfirmed(value)
  return outcome
}

export const updateWater = async (id: number, amount: number): Promise<Outcome> =>
  (await outcomeOf(() => changeWater(id, amount))).outcome

export const deleteWater = async (id: number): Promise<Outcome> => {
  const response = await fetch(`/api/water-entries/${id}`, { method: 'DELETE' }).catch(
    () => undefined,
  )
  if (response?.status === 401) logInAgain()
  if (response?.status === 401) return 'unauthorized'
  if (response?.status === 404) return 'gone'
  return response?.ok === true ? 'saved' : 'failed'
}
