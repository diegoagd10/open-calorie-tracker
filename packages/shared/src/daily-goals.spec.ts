import { describe, expect, it } from 'vite-plus/test'
import { MAX_DAILY_GOAL, dailyGoalInputSchema, dailyGoalsUpdateSchema } from './daily-goals'

describe('dailyGoalsUpdateSchema', () => {
  it.each([1, MAX_DAILY_GOAL])('accepts a goal of %s', (calories) => {
    expect(dailyGoalsUpdateSchema.parse({ calories })).toEqual({ calories })
  })

  it.each([0, MAX_DAILY_GOAL + 1, 12.5])('rejects a goal of %s', (calories) => {
    expect(dailyGoalsUpdateSchema.safeParse({ calories }).success).toBe(false)
  })
})

describe('dailyGoalInputSchema', () => {
  it.each(['1', '1850', String(MAX_DAILY_GOAL)])('accepts the whole number %j', (text) => {
    expect(dailyGoalInputSchema.parse(text)).toBe(Number(text))
  })

  it.each(['', '0', '1850.5', '1850,5', '1850.0', '100000', '-1', '1e3', '1 850', '1a2'])(
    'rejects the full input %j without dropping characters',
    (text) => {
      expect(dailyGoalInputSchema.safeParse(text).success).toBe(false)
    },
  )
})
