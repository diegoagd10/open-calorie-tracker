import type { WeightGoal, WeightGoalUpdate } from '@open-calorie-tracker/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { saveWeightGoal } from '@/app/settings/actions'
import type { SaveResult } from '@/lib/save-action'
import { requestJson } from '@/lib/request-json'
import { logInAgain } from '../requests'
import { useLogInWhenExpired } from '../use-log-in-when-expired'

const WEIGHT_GOAL_KEY = ['weight-goal']

const FAILED: SaveResult<WeightGoal> = { status: 'failed' }

export const useWeightGoal = () => {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: WEIGHT_GOAL_KEY,
    queryFn: () => requestJson<WeightGoal | null>('/api/weight-goal'),
  })
  const mutation = useMutation({ mutationFn: saveWeightGoal })
  const running = useRef(false)
  const expired = useLogInWhenExpired(query.error)

  const save = async (update: WeightGoalUpdate): Promise<WeightGoal | undefined> => {
    if (running.current) return undefined
    running.current = true
    const result = await mutation.mutateAsync(update).catch(() => FAILED)
    if (result.status === 'unauthorized') {
      logInAgain()
      return undefined
    }
    running.current = false
    if (result.status !== 'saved') return undefined
    queryClient.setQueryData(WEIGHT_GOAL_KEY, result.value)
    return result.value
  }

  const outcome = mutation.data?.status
  return {
    goal: query.data,
    failed:
      (query.isError && !expired) ||
      mutation.isError ||
      outcome === 'invalid' ||
      outcome === 'failed',
    saving: mutation.isPending || outcome === 'unauthorized',
    save,
  }
}
