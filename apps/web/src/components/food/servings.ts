import { MAX_QUANTITY, MIN_QUANTITY, toTwoDecimals } from '@open-calorie-tracker/shared'
import { formatNumber } from '@/components/food-log/format'

export const canAddServing = (servings: number) => servings + 1 <= MAX_QUANTITY

export const canRemoveServing = (servings: number) => servings - 1 >= MIN_QUANTITY

export const addServing = (servings: number) => servings + 1

export const removeServing = (servings: number) => servings - 1

export const perServingValue = (value: string) => {
  const number = Number(value)
  return value === '' || Number.isNaN(number) ? undefined : number
}

export const goalStatus = (today: number, goal: number) => {
  if (today < goal) return `${formatNumber(toTwoDecimals(goal - today))} to go`
  if (today === goal) return 'goal reached'
  return `${formatNumber(toTwoDecimals(today - goal))} over`
}
