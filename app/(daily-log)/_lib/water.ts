import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'

const USUAL_GOAL = 64

export const waterGoal = (goals: DailyGoal[]): number =>
  goals.find(({ measure }) => measure === 'water')?.amount ?? USUAL_GOAL

export const totalWater = (amounts: number[]): number =>
  amounts.reduce((total, amount) => total + Math.round(amount * 10), 0) / 10
