import type {
  CreateFoodEntryInput,
  FoodEntryInput,
  ServingSize,
} from '@open-calorie-tracker/shared'
import { addServingSize, changeFood, logFood, removeFood } from '@/app/entries'
import { outcomeOf } from '@/components/entry-outcome'
import type { Outcome } from '@/components/requests'

export const saveServingSize = async (
  name: string,
): Promise<{ outcome: Outcome; servingSize?: ServingSize }> => {
  const { outcome, value } = await outcomeOf(() => addServingSize({ name }))
  return value === undefined ? { outcome } : { outcome, servingSize: value }
}

export const addFood = async (entry: CreateFoodEntryInput): Promise<Outcome> =>
  (await outcomeOf(() => logFood(entry))).outcome

export const updateFood = async (id: number, entry: FoodEntryInput): Promise<Outcome> =>
  (await outcomeOf(() => changeFood(id, entry))).outcome

export const deleteFood = async (id: number): Promise<Outcome> =>
  (await outcomeOf(() => removeFood(id))).outcome
