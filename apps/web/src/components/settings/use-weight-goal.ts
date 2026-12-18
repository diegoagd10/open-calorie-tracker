import type { WeightGoal, WeightGoalUpdate } from '@open-calorie-tracker/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { requestJson } from '@/lib/request-json'
import { logInAgain, useLogInWhenExpired } from '../requests'

const WEIGHT_GOAL_KEY = ['weight-goal']

type Result = { status: 'saved'; goal: WeightGoal } | { status: 'unauthorized' | 'failed' }

const putWeightGoal = async (update: WeightGoalUpdate): Promise<Result> => {
  const response = await fetch('/api/weight-goal', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  })
  if (response.status === 401) return { status: 'unauthorized' }
  if (!response.ok) return { status: 'failed' }
  return { status: 'saved', goal: (await response.json()) as WeightGoal }
}

const FAILED: Result = { status: 'failed' }

export const useWeightGoal = () => {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: WEIGHT_GOAL_KEY,
    queryFn: () => requestJson<WeightGoal | null>('/api/weight-goal'),
  })
  const mutation = useMutation({ mutationFn: putWeightGoal })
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
    queryClient.setQueryData(WEIGHT_GOAL_KEY, result.goal)
    return result.goal
  }

  const outcome = mutation.data?.status
  return {
    goal: query.data,
    failed: (query.isError && !expired) || mutation.isError || outcome === 'failed',
    saving: mutation.isPending || outcome === 'unauthorized',
    save,
  }
}
