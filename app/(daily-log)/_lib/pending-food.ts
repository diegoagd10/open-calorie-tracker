import { allPending, dropPending, isPending, keepPending } from '../../_shared/_lib/pending'
import type { FoodChange } from './food-changes.model'
import { PendingFood } from './pending-food.model'

const FOOD = 'food'
const UNDO_MS = 5000

export const undoTime = ({ undoUntil }: PendingFood): number =>
  Math.min(Math.max(undoUntil - Date.now(), 0), UNDO_MS)

export const pendingFood = (): PendingFood[] =>
  allPending(FOOD).flatMap((text) => {
    try {
      return [PendingFood.parse(JSON.parse(text))]
    } catch {
      return []
    }
  })

export const keepFood = (pending: PendingFood): void =>
  keepPending(FOOD, pending.requestId, JSON.stringify(pending))

export const isFoodPending = ({ requestId }: PendingFood): boolean => isPending(FOOD, requestId)

export const dropFood = ({ requestId }: PendingFood): void => dropPending(FOOD, requestId)

export const newPendingFood = (change: FoodChange): PendingFood => {
  const deletes = change.deletedMeal !== undefined || change.deletedIngredient !== undefined
  const pending = {
    ...change,
    requestId: crypto.randomUUID(),
    undoUntil: deletes ? Date.now() + UNDO_MS : 0,
    sent: !deletes,
    failed: false,
  }
  keepFood(pending)
  return pending
}
