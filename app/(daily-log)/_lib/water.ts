import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'

const USUAL_GOAL = 64

export const waterGoal = (goals: DailyGoal[]): number =>
  goals.find(({ measure }) => measure === 'water')?.amount ?? USUAL_GOAL

export const totalWater = (amounts: number[]): number =>
  Math.round(amounts.reduce((total, amount) => total + amount, 0) * 10) / 10
