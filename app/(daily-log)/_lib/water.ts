export const DAILY_WATER_GOAL = 64

export const totalWater = (amounts: number[]): number =>
  Math.round(amounts.reduce((total, amount) => total + amount, 0) * 10) / 10
