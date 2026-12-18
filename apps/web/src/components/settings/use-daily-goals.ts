import type { DailyGoals, DailyGoalsUpdate } from '@open-calorie-tracker/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { type SaveDailyGoalsResult, saveDailyGoals } from '@/app/settings/actions'
import { RequestError, requestJson } from '@/lib/request-json'
import { logInAgain } from '../requests'

const DAILY_GOALS_KEY = ['daily-goals']

const FAILED: SaveDailyGoalsResult = { status: 'failed' }

export const useDailyGoals = () => {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: DAILY_GOALS_KEY,
    queryFn: () => requestJson<DailyGoals>('/api/daily-goals'),
  })
  const mutation = useMutation({ mutationFn: saveDailyGoals })
  const running = useRef(false)

  const expired = query.error instanceof RequestError && query.error.status === 401
  useEffect(() => {
    if (expired) logInAgain()
  }, [expired])

  const save = async (changes: DailyGoalsUpdate): Promise<DailyGoals | undefined> => {
    if (running.current) return undefined
    running.current = true
    const result = await mutation.mutateAsync(changes).catch(() => FAILED)
    if (result.status === 'unauthorized') {
      logInAgain()
      return undefined
    }
    running.current = false
    if (result.status !== 'saved') return undefined
    queryClient.setQueryData(DAILY_GOALS_KEY, result.goals)
    return result.goals
  }

  const outcome = mutation.data?.status
  return {
    goals: query.data,
    failed:
      (query.isError && !expired) ||
      mutation.isError ||
      outcome === 'invalid' ||
      outcome === 'failed',
    saving: mutation.isPending || outcome === 'unauthorized',
    save,
  }
}
