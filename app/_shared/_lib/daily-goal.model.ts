export type DailyGoal = { measure: string; type: string; amount: number }

export type GoalFrom = DailyGoal & { startDate: string }
