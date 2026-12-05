import { toTwoDecimals } from './decimal'

export function totalOf(perServing: number, quantity: number): number
export function totalOf(perServing: number | null, quantity: number): number | null
export function totalOf(perServing: number | null, quantity: number) {
  return perServing === null ? null : toTwoDecimals(perServing * quantity)
}

export function perServingOf(total: number, quantity: number): number
export function perServingOf(total: number | null, quantity: number): number | null
export function perServingOf(total: number | null, quantity: number) {
  return total === null ? null : toTwoDecimals(total / quantity)
}

export const toPerServingValue = toTwoDecimals
