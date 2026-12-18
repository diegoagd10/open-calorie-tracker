import type { DailyLog, WaterLogEntry } from '@open-calorie-tracker/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { useLogInWhenExpired } from '../use-log-in-when-expired'
import { addAmounts } from '../water/water-amount'
import type { Today } from './use-today'

const requestDailyLog = async ({ date, timeZone }: Today): Promise<DailyLog> => {
  const response = await fetch(`/api/daily-log?${new URLSearchParams({ date, timeZone })}`, {
    cache: 'no-store',
  })
  if (!response.ok) throw new Error(`daily log answered ${response.status}`)
  return (await response.json()) as DailyLog
}

const dailyLogKey = (date?: string, timeZone?: string) => ['daily-log', date, timeZone]

export const useDailyLog = (today: Today | null) => {
  const date = today?.date
  const timeZone = today?.timeZone
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: dailyLogKey(date, timeZone),
    queryFn: () => requestDailyLog({ date: date ?? '', timeZone: timeZone ?? '' }),
    enabled: date !== undefined && timeZone !== undefined,
  })
  const [confirmedWater, setConfirmedWater] = useState<WaterLogEntry>()
  const expired = useLogInWhenExpired(query.error)
  const { refetch } = query

  const confirmWater = (entry: WaterLogEntry) => {
    if (timeZone === undefined) return
    const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(entry.loggedAt))
    if (day !== date) return
    setConfirmedWater(entry)
    queryClient.setQueryData<DailyLog>(dailyLogKey(date, timeZone), (current) => {
      if (current === undefined) return current
      if (current.entries.some(({ type, id }) => type === entry.type && id === entry.id)) {
        return current
      }
      const entries = [...current.entries, entry]
      entries.sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
      const water = addAmounts(current.totals.water, entry.amount)
      return { ...current, entries, totals: { ...current.totals, water } }
    })
  }

  const reload = useCallback(async () => {
    if (date === undefined || timeZone === undefined) return
    if ((await refetch()).isSuccess) setConfirmedWater(undefined)
  }, [date, timeZone, refetch])

  return {
    log: query.data,
    failed: query.isError && !expired,
    reload,
    confirmWater,
    confirmedWater,
  }
}
