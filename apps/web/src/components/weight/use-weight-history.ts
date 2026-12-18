import type { WeightEntry, WeightHistory } from '@open-calorie-tracker/shared'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { logWeight } from '@/app/weight/actions'
import { logInAgain } from '@/components/requests'
import { useLogInWhenExpired } from '@/components/use-log-in-when-expired'
import { requestJson } from '@/lib/request-json'
import type { SaveResult } from '@/lib/save-action'

const FAILED: SaveResult<WeightEntry> = { status: 'failed' }

export const useWeightHistory = () => {
  const query = useQuery({
    queryKey: ['weight-history'],
    queryFn: () => requestJson<WeightHistory>('/api/weight-history'),
  })
  const mutation = useMutation({ mutationFn: logWeight })
  const [confirmed, setConfirmed] = useState<WeightEntry>()
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const running = useRef(false)
  const expired = useLogInWhenExpired(query.error)

  const reload = async () => {
    if ((await query.refetch()).isSuccess) setConfirmed(undefined)
  }

  const refresh = async () => {
    if (running.current) return
    running.current = true
    setRefreshing(true)
    await reload()
    setRefreshing(false)
    running.current = false
  }

  const log = async (weight: number, timeZone: string) => {
    if (running.current) return false
    running.current = true
    setSaving(true)
    const result = await mutation.mutateAsync({ weight, timeZone }).catch(() => FAILED)
    if (result.status === 'unauthorized') {
      logInAgain()
      return false
    }
    if (result.status === 'saved') {
      setConfirmed(result.value)
      await reload()
    }
    running.current = false
    setSaving(false)
    return result.status === 'saved'
  }

  const outcome = mutation.data?.status
  return {
    history: query.data,
    confirmed,
    failed:
      (query.isError && !expired && confirmed === undefined) ||
      mutation.isError ||
      outcome === 'invalid' ||
      outcome === 'failed',
    saving,
    refreshing,
    log,
    refresh,
  }
}
