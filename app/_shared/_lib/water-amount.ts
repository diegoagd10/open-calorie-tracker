import { formatNumber } from './formatters'

const LEAST = 0.1
const MOST = 128

export const WATER_AMOUNT_MESSAGE = `Enter ${LEAST} to ${MOST} fl oz with up to one decimal place.`

export const parseWaterAmount = (text: string): number | undefined => {
  if (!/^(\d+|\d*[.,]\d)$/.test(text.trim())) return undefined
  const amount = Number(text.replace(',', '.'))
  return amount >= LEAST && amount <= MOST ? amount : undefined
}

export const formatAmount = (amount: number): string => `${formatNumber(amount)} fl oz`
