import type { Ingredient } from './api/models'
import type { Measure } from './nutrition.model'

export type FoodField = {
  key: 'name' | 'servingSize' | 'quantity' | Measure
  label: string
  inputMode: 'decimal' | 'text'
  maxLength?: number
  value: string
  error: string | undefined
  onChange: (value: string) => void
}

export type FoodDraft = {
  food: Ingredient | undefined
  fields: FoodField[]
  submit: (save: (food: Ingredient) => void) => void
}
