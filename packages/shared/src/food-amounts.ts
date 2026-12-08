import type { Nutrient } from './daily-log'
import { toTwoDecimals } from './decimal'

export const NUTRIENTS: readonly Nutrient[] = [
  'protein',
  'carbohydrate',
  'fat',
  'fiber',
  'sugar',
  'sodium',
]

export type FoodAmounts = { calories: number } & Record<Nutrient, number | null>

export function totalOf(perServing: number, quantity: number): number
export function totalOf(perServing: number | null, quantity: number): number | null
export function totalOf(perServing: number | null, quantity: number) {
  return perServing === null ? null : toTwoDecimals(perServing * quantity)
}

export const toPerServingValue = toTwoDecimals

const mapAmounts = (amounts: FoodAmounts, map: (value: number) => number): FoodAmounts => {
  const nutrients = NUTRIENTS.map((nutrient) => {
    const value = amounts[nutrient]
    return [nutrient, value === null ? null : map(value)]
  })
  return {
    calories: map(amounts.calories),
    ...(Object.fromEntries(nutrients) as Record<Nutrient, number | null>),
  }
}

export const entryTotalsOf = (perServing: FoodAmounts, quantity: number) =>
  mapAmounts(perServing, (value) => totalOf(value, quantity))

export const perServingValuesOf = (stored: FoodAmounts) => mapAmounts(stored, toPerServingValue)
