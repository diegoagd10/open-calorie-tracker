'use client'

import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { GoalCard } from '../../_shared/_components/goal-card'
import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import type { GoalChoice } from '../_lib/goal-choice.model'
import { setDailyGoal } from '../_lib/goals-actions'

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
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format

  const save = (next: DailyGoal): void => {
    setChanged(next)
    startTransition(async () => {
      try {
        await setDailyGoal(date, next)
        setFailed(false)
        router.refresh()
      } catch (failure) {
        Sentry.captureException(failure)
        setChanged(undefined)
        setFailed(true)
        router.refresh()
      }
    })
  }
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
      amount={goal?.type === 'not_tracked' ? 'Off' : format(amount)}
      unit={
        goal?.type === 'not_tracked'
          ? 'not counted'
          : goal || measure === 'water'
            ? unit
            : 'not set'
      }
      following={following}
      options={always ? picks.map((pick) => ({ label: format(pick), value: String(pick) })) : TYPES}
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
