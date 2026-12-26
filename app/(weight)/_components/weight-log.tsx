'use client'

import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Ruler } from '../../_shared/_components/ruler'
import { WeightPath } from '../../_shared/_components/weight-path'
import { formatNumber } from '../../_shared/_lib/formatters'
import { useSubmission } from '../../_shared/_lib/use-submission'
import { dropWeighIn } from '../../_shared/_lib/pending-weigh-ins'
import { logWeighIn } from '../../_shared/_lib/weigh-in-actions'
import type { Weight } from '../_lib/weight.model'
import { WeightGoalForm } from './weight-goal-form'

const FIRST_GUESS = 160

type WeightLogProps = { weight: Weight; today: string }

const pounds = (value: number): string => `${formatNumber(Math.abs(value), 1)} lb`

export function WeightLog({ weight: { weighIns, goalWeight }, today }: WeightLogProps) {
  const { pending, error, submit } = useSubmission(() => undefined)
  const first = weighIns[0]?.weight
  const last = weighIns.at(-1)
  const [shown, setShown] = useState(last?.weight ?? FIRST_GUESS)
  const saved = last?.date === today && last.weight === shown

  return (
    <>
      <Ruler label="Today’s weight" hint="Slide the ruler" value={shown} onChange={setShown} />
      <Button
        pending={pending}
        disabled={saved}
        onClick={() =>
          void submit(async () => {
            await logWeighIn(today, shown)
            dropWeighIn(today)
          })
        }
      >
        {saved ? 'Saved today' : `Save ${shown.toFixed(1)} lb`}
      </Button>
      {error && <Alert>{error}</Alert>}
      {first !== undefined && goalWeight !== undefined && goalWeight < first && (
        <WeightPath
          title="The way down"
          start={first}
          now={shown}
          goal={goalWeight}
          facts={[
            { label: shown > first ? 'Gained' : 'Lost', value: pounds(first - shown) },
            { label: 'To go', value: pounds(Math.max(shown - goalWeight, 0)) },
            {
              label: 'Done',
              value: `${Math.round(Math.min(Math.max((first - shown) / (first - goalWeight), 0), 1) * 100)}%`,
            },
          ]}
        />
      )}
      <WeightGoalForm
        key={`${first} ${goalWeight}`}
        start={first}
        goal={goalWeight}
        today={today}
      />
    </>
  )
}
