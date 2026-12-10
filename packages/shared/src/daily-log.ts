import { type Nutrient, nutrientRecord } from './nutrients'

export type DailyGoals = Record<'calories' | Nutrient | 'water', number>

export const DEFAULT_DAILY_GOALS: DailyGoals = {
  calories: 1600,
  ...nutrientRecord(({ defaultGoal }) => defaultGoal),
  water: 64,
}

export type DailyTotals = DailyGoals & { foodEntries: number }

export type FoodLogEntry = {
  id: number
  type: 'food'
  loggedAt: string
  name: string
  source: 'manual'
  servingSize: string
  quantity: number
  calories: number
  perServing: { calories: number } & Record<Nutrient, number | null>
} & Record<Nutrient, number | null>

export type WaterLogEntry = { id: number; type: 'water'; loggedAt: string; amount: number }

export type LogEntry = FoodLogEntry | WaterLogEntry

export type DailyLog = {
  date: string
  timeZone: string
  goals: DailyGoals
  totals: DailyTotals
  entries: LogEntry[]
}

export const DAILY_SUMMARIES_MAX_DAYS = 31

export type DaySummary = { date: string; calories: number; foodEntries: number }

export type DailySummaries = {
  from: string
  to: string
  timeZone: string
  goals: DailyGoals
  days: DaySummary[]
}
