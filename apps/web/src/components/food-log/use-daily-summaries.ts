import type { DailySummaries, DaySummary } from '@open-calorie-tracker/shared'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import { requestJson } from '@/lib/request-json'
import { parseDay, weekOf } from './format'
import { shiftDay } from './selected-day'
import type { Today } from './use-today'

export type WeekSummaries = { calorieGoal: number; days: Record<string, DaySummary> }

const toWeek = (loaded: DailySummaries): WeekSummaries => ({
  calorieGoal: loaded.goals.calories,
  days: Object.fromEntries(loaded.days.map((summary) => [summary.date, summary])),
})

let rangeVisits = 0

export const useDailySummaries = (day: Today | null) => {
  const monday = day === null ? undefined : weekOf(parseDay(day.date))[0]?.toISOString()
  const from = monday === undefined ? undefined : shiftDay(monday.slice(0, 10), -7)
  const to = from === undefined ? undefined : shiftDay(from, 20)
  const timeZone = day?.timeZone

  const range = `${from} ${to} ${timeZone}`
  const visit = useMemo(() => `${range} #${++rangeVisits}`, [range])
  const query = useQuery({
    queryKey: ['daily-summaries', visit],
    queryFn: () =>
      requestJson<DailySummaries>(
        `/api/daily-summaries?${new URLSearchParams({ from: from ?? '', to: to ?? '', timeZone: timeZone ?? '' })}`,
      ),
    enabled: from !== undefined && to !== undefined && timeZone !== undefined,
    placeholderData: keepPreviousData,
    select: toWeek,
  })
  const { refetch } = query

  const reload = useCallback(async () => {
    await refetch()
  }, [refetch])

  return { summaries: query.data, reload }
}
