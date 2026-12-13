import { z } from 'zod'

export const hasAtMostDecimals = (decimals: number) => {
  const pattern = new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`)
  return (value: number) => pattern.test(String(value))
}

export const hasAtMostOneDecimal = hasAtMostDecimals(1)

export const decimalInput = (decimals: number) =>
  z
    .string()
    .regex(new RegExp(`^(?:\\d+|\\d*[.,]\\d{1,${decimals}})$`))
    .transform((text) => Number(text.replace(',', '.')))

export const toTwoDecimals = (value: number) => {
  const shifted = Number(`${value}e2`)
  if (Number.isNaN(shifted)) return Math.round(value * 100) / 100
  return Number(`${Math.round(shifted)}e-2`)
}
