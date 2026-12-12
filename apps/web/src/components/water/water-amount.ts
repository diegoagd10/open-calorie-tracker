import {
  MAX_WATER_AMOUNT,
  WATER_PRESETS,
  waterAmountInputSchema,
} from '@open-calorie-tracker/shared'

export const loggableAmount = (value: string) => waterAmountInputSchema.safeParse(value).data

export type WaterName = (typeof WATER_PRESETS)[number]['name'] | 'Water'

export const waterName = (amount: number): WaterName =>
  WATER_PRESETS.find((preset) => preset.amount === amount)?.name ?? 'Water'

export const addAmounts = (a: number, b: number) => Math.round((a + b) * 10) / 10

export const stepAmount = (amount: number | undefined, step: 1 | -1) => {
  if (amount === undefined) return undefined
  const next = addAmounts(amount, step)
  return next > 0 && next <= MAX_WATER_AMOUNT ? String(next) : undefined
}
