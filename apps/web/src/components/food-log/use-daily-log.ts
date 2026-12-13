import type { DailyLog, WaterLogEntry } from '@open-calorie-tracker/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { addAmounts } from '../water/water-amount'
import type { Today } from './use-today'
import { logInAgain } from '../requests'

type LoadResult = { log: DailyLog } | 'unauthorized' | 'failed'

const requestDailyLog = async ({ date, timeZone }: Today): Promise<LoadResult> => {
  try {
    const response = await fetch(`/api/daily-log?${new URLSearchParams({ date, timeZone })}`, {
      cache: 'no-store',
    })
    if (response.status === 401) return 'unauthorized'
    if (!response.ok) return 'failed'
    return { log: (await response.json()) as DailyLog }
  } catch {
    return 'failed'
  }
}

export const useDailyLog = (today: Today | null) => {
  const [log, setLog] = useState<DailyLog>()
  const [failed, setFailed] = useState(false)
  const [confirmedWater, setConfirmedWater] = useState<WaterLogEntry>()
  const generation = useRef(0)

  const date = today?.date
  const timeZone = today?.timeZone

  const apply = useCallback((result: LoadResult) => {
    if (result === 'unauthorized') {
      logInAgain()
      return
    }
    setFailed(result === 'failed')
    if (result !== 'failed') {
      setLog(result.log)
      setConfirmedWater(undefined)
    }
  }, [])

  const confirmWater = (entry: WaterLogEntry) => {
    if (timeZone === undefined) return
    const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(entry.loggedAt))
    if (day !== date) return
    setConfirmedWater(entry)
    setLog((current) => {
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

  useEffect(() => {
    if (date === undefined || timeZone === undefined) return
    const requests = generation
    const request = ++requests.current
    void requestDailyLog({ date, timeZone }).then((result) => {
      if (request === requests.current) apply(result)
    })
    return () => {
      requests.current++
    }
  }, [date, timeZone, apply])

  const reload = useCallback(async () => {
    if (date === undefined || timeZone === undefined) return
    const request = ++generation.current
    const result = await requestDailyLog({ date, timeZone })
    if (request === generation.current) apply(result)
  }, [date, timeZone, apply])

  return { log, failed, reload, confirmWater, confirmedWater }
}
