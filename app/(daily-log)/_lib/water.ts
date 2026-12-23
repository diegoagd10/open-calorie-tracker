import { WaterAmount, WaterAmountMax, WaterAmountMin } from './api/models'

export const DAILY_WATER_GOAL = 64

export const WATER_PRESETS = [
  { name: 'Glass', icon: 'glass', amount: 8 },
  { name: 'Bottle', icon: 'bottle', amount: 16 },
  { name: 'Gallon', icon: 'gallon', amount: WaterAmountMax },
] as const

export const WATER_AMOUNT_MESSAGE = `Enter ${WaterAmountMin} to ${WaterAmountMax} fl oz with up to one decimal place.`

export const parseWaterAmount = (text: string): number | undefined => {
  if (!/^(\d+|\d*[.,]\d)$/.test(text.trim())) return undefined
  const amount = Number(text.replace(',', '.'))
  return WaterAmount.safeParse(amount).data
}

export const totalWater = (amounts: number[]): number =>
  Math.round(amounts.reduce((total, amount) => total + amount, 0) * 10) / 10
