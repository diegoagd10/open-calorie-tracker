import type { Meal } from './api/models'
import type { PendingFood } from './pending-food.model'

export type FoodChange = Pick<
  PendingFood,
  'name' | 'newMeal' | 'arrangement' | 'deletedMeal' | 'deletedIngredient'
>

export type Arrangement = NonNullable<PendingFood['arrangement']>

export type ShownMeal = Meal & { pending: PendingFood | undefined }

export type FoodMessage = {
  key: string
  text: string
  failed: boolean
  onUndo: (() => void) | undefined
  onRetry: (() => void) | undefined
  onDismiss: (() => void) | undefined
}

export type FoodChanges = {
  changes: PendingFood[]
  messages: FoodMessage[]
  start: (change: FoodChange) => void
  retry: (pending: PendingFood) => void
  dismiss: (pending: PendingFood) => void
}
