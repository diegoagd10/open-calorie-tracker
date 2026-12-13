import { toTwoDecimals } from './decimal'

const hundredths = (value: number) => Math.round(value * 100)

export function totalOf(perServing: number, quantity: number): number
export function totalOf(perServing: number | null, quantity: number): number | null
export function totalOf(perServing: number | null, quantity: number) {
  if (perServing === null) return null
  const product = hundredths(perServing) * hundredths(quantity)
  return Math.round(product / 100) / 100
}

export const toPerServingValue = toTwoDecimals
