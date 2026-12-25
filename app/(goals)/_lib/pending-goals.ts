import { allPending, dropPending, keepPending } from '../../_shared/_lib/pending'
import { PendingGoal } from './pending-goal.model'

const GOAL = 'goal'

export const pendingGoals = (measure: string): PendingGoal[] =>
  allPending(GOAL).flatMap((text) => {
    try {
      const pending = PendingGoal.parse(JSON.parse(text))
      return pending.measure === measure ? [pending] : []
    } catch {
      return []
    }
  })

export const keepGoal = (goal: PendingGoal): void =>
  keepPending(GOAL, `${goal.date} ${goal.measure}`, JSON.stringify(goal))

export const dropGoal = ({ date, measure, type, amount }: PendingGoal): void => {
  const kept = pendingGoals(measure).find((goal) => goal.date === date)
  if (!kept || (kept.type === type && kept.amount === amount))
    dropPending(GOAL, `${date} ${measure}`)
}
