import { MAX_QUANTITY, MIN_QUANTITY, toTwoDecimals } from '@open-calorie-tracker/shared'
import { formatNumber } from '@/components/food-log/format'

export const isWholeQuantity = (quantity: number) => Number.isInteger(quantity)

export const increaseQuantity = (quantity: number) => Math.floor(quantity) + 1

export const decreaseQuantity = (quantity: number) => Math.ceil(quantity) - 1

export const canIncreaseQuantity = (quantity: number) => increaseQuantity(quantity) <= MAX_QUANTITY

export const canDecreaseQuantity = (quantity: number) => decreaseQuantity(quantity) >= MIN_QUANTITY

export const perServingValue = (value: string) => {
  const number = Number(value)
  return value === '' || Number.isNaN(number) ? undefined : number
}

export const goalStatus = (today: number, goal: number) => {
  if (today < goal) return `${formatNumber(toTwoDecimals(goal - today))} to go`
  if (today === goal) return 'goal reached'
  return `${formatNumber(toTwoDecimals(today - goal))} over`
}
