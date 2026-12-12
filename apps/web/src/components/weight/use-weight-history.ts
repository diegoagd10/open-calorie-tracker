import type { WeightEntry, WeightHistory } from '@open-calorie-tracker/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { logInAgain, sendRequest } from '@/components/requests'

type LoadResult = { history: WeightHistory } | 'unauthorized' | 'failed'

const requestHistory = async (): Promise<LoadResult> => {
  try {
    const response = await fetch('/api/weight-history', { cache: 'no-store' })
    if (response.status === 401) return 'unauthorized'
    if (!response.ok) return 'failed'
    return { history: (await response.json()) as WeightHistory }
  } catch {
    return 'failed'
  }
}

export const useWeightHistory = () => {
  const [history, setHistory] = useState<WeightHistory>()
  const [confirmed, setConfirmed] = useState<WeightEntry>()
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const running = useRef(false)

  const apply = useCallback((result: LoadResult, saved?: WeightEntry) => {
    if (result === 'unauthorized') logInAgain()
    else if (result === 'failed') {
      if (saved === undefined) setFailed(true)
    } else {
      setHistory(result.history)
      setConfirmed(undefined)
    }
  }, [])

  useEffect(() => {
    let current = true
    void requestHistory().then((result) => {
      if (current) apply(result)
    })
    return () => {
      current = false
    }
  }, [apply])

  const refresh = async () => {
    if (running.current) return
    running.current = true
    setRefreshing(true)
    apply(await requestHistory(), confirmed)
    setRefreshing(false)
    running.current = false
  }

  const log = async (weight: number, timeZone: string) => {
    if (running.current) return false
    running.current = true
    setSaving(true)
    setFailed(false)
    const { outcome, response } = await sendRequest('POST', '/api/weight-entries', {
      weight,
      timeZone,
    })
    if (response !== undefined) {
      const saved = (await response.json().catch(() => undefined)) as WeightEntry | undefined
      setConfirmed(saved)
      apply(await requestHistory(), saved)
    } else if (outcome !== 'unauthorized') setFailed(true)
    running.current = false
    setSaving(false)
    return outcome === 'saved'
  }

  return { history, confirmed, failed, saving, refreshing, log, refresh }
}
