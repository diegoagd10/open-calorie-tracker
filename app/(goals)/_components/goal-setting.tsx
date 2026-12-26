'use client'

import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { useEffectEvent, useLayoutEffect, useState, useTransition } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { GoalCard } from '../../_shared/_components/goal-card'
import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'
import { formatNumber } from '../../_shared/_lib/formatters'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { isLeaving } from '../../_shared/_lib/pending'
import type { GoalChoice } from '../_lib/goal-choice.model'
import { setDailyGoal } from '../_lib/goals-actions'
import { dropGoal, keepGoal, pendingGoals } from '../_lib/pending-goals'
import type { PendingGoal } from '../_lib/pending-goal.model'

const MOST = 99_999
const TYPES = [
  { label: 'At least', value: 'at_least' },
  { label: 'At most', value: 'at_most' },
  { label: 'Don’t track', value: 'not_tracked' },
]

type GoalSettingProps = { choice: GoalChoice; saved: DailyGoal | undefined; date: string }

export function GoalSetting({ choice, saved, date }: GoalSettingProps) {
  const router = useRouter()
  const { measure, label, unit, tone, step, suggested, picks } = choice
  const [changed, setChanged] = useState<DailyGoal>()
  const [failed, setFailed] = useState(false)
  const [, startTransition] = useTransition()
  const goal = changed ?? saved
  const amount = goal?.amount ?? suggested
  const always = picks.length > 0
  const following = always || (goal !== undefined && goal.type !== 'not_tracked')

  const send = async (pending: PendingGoal): Promise<void> => {
    const { date: startDate, ...next } = pending
    try {
      await setDailyGoal(startDate, next)
      setFailed(false)
    } catch (failure) {
      if (isLeaving()) return
      Sentry.captureException(failure)
      setChanged(undefined)
      setFailed(true)
    }
    dropGoal(pending)
    router.refresh()
  }
  const save = (next: DailyGoal): void => {
    const pending = { date, measure, type: next.type, amount: next.amount }
    keepGoal(pending)
    setChanged(next)
    startTransition(() => send(pending))
  }
  const resume = useEffectEvent(() => {
    for (const pending of pendingGoals(measure)) startTransition(() => send(pending))
  })
  useLayoutEffect(() => resume(), [])

  const saveAmount = (next: number): void =>
    save({
      measure,
      type: always ? (measure === 'water' ? 'at_least' : 'at_most') : (goal?.type ?? 'at_least'),
      amount: Math.min(Math.max(Math.round(next * 100) / 100, step), MOST),
    })

  return (
    <GoalCard
      label={label}
      tone={tone}
      amount={goal?.type === 'not_tracked' ? 'Off' : formatNumber(amount, 2)}
      unit={
        goal?.type === 'not_tracked'
          ? 'not counted'
          : goal || measure === 'water'
            ? unit
            : 'not set'
      }
      following={following}
      options={
        always
          ? picks.map((pick) => ({ label: formatNumber(pick, 2), value: String(pick) }))
          : TYPES
      }
      value={always ? String(goal || measure === 'water' ? amount : '') : (goal?.type ?? '')}
      onLess={() => saveAmount(amount - step)}
      onMore={() => saveAmount(amount + step)}
      onPick={(value) =>
        always ? saveAmount(Number(value)) : save({ measure, type: value, amount })
      }
    >
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </GoalCard>
  )
}
