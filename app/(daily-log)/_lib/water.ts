const MAX_WATER_AMOUNT = 128

export const DAILY_WATER_GOAL = 64

export const WATER_PRESETS = [
  { name: 'Glass', amount: 8 },
  { name: 'Bottle', amount: 16 },
  { name: 'Gallon', amount: MAX_WATER_AMOUNT },
] as const

export const WATER_AMOUNT_MESSAGE = `Enter 0.1 to ${MAX_WATER_AMOUNT} fl oz with up to one decimal place.`

export const isWaterAmount = (amount: number): boolean =>
  amount > 0 && amount <= MAX_WATER_AMOUNT && /^\d+(\.\d)?$/.test(String(amount))

export const parseWaterAmount = (text: string): number | undefined => {
  if (!/^(\d+|\d*[.,]\d)$/.test(text.trim())) return undefined
  const amount = Number(text.replace(',', '.'))
  return isWaterAmount(amount) ? amount : undefined
}

export const totalWater = (amounts: number[]): number =>
  Math.round(amounts.reduce((total, amount) => total + amount, 0) * 10) / 10
