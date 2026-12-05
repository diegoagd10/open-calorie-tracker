import { MAX_QUANTITY, MIN_QUANTITY, toTwoDecimals } from '@open-calorie-tracker/shared'
import { formatNumber } from '@/components/food-log/format'

const QUANTITY_STEP = 0.5

export const increaseQuantity = (quantity: number) =>
  Math.min(MAX_QUANTITY, toTwoDecimals(quantity + QUANTITY_STEP))

export const decreaseQuantity = (quantity: number) =>
  Math.max(MIN_QUANTITY, toTwoDecimals(quantity - QUANTITY_STEP))

export const canIncreaseQuantity = (quantity: number) => quantity < MAX_QUANTITY

export const canDecreaseQuantity = (quantity: number) => quantity > MIN_QUANTITY

export const perServingValue = (value: string) => {
  const number = Number(value)
  return value === '' || Number.isNaN(number) ? undefined : number
}

export const goalStatus = (today: number, goal: number) => {
  if (today < goal) return `${formatNumber(toTwoDecimals(goal - today))} to go`
  if (today === goal) return 'goal reached'
  return `${formatNumber(toTwoDecimals(today - goal))} over`
}
