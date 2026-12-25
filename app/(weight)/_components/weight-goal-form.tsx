import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { TextField } from '../../_shared/_components/decimal-field'
import { FieldGrid, Form, FormHeading } from '../../_shared/_components/form'
import { ApiFailure } from '../../_shared/_lib/api-failure'
import { POUNDS_MESSAGE, parsePounds } from '../../_shared/_lib/pounds'
import { useSubmission } from '../../_shared/_lib/use-submission'
import { saveWeightGoal } from '../_lib/weight-actions'

const TOO_HIGH = 'Your goal must be below your starting weight.'

type WeightGoalFormProps = { start: number | undefined; goal: number | undefined; today: string }

export function WeightGoalForm({ start, goal, today }: WeightGoalFormProps) {
  const { pending, error, submit } = useSubmission(() => undefined)
  const [startText, setStartText] = useState(String(start ?? ''))
  const [goalText, setGoalText] = useState(String(goal ?? ''))
  const [rejected, setRejected] = useState(false)
  const startWeight = parsePounds(startText)
  const goalWeight = parsePounds(goalText)
  const tooHigh = startWeight !== undefined && goalWeight !== undefined && goalWeight >= startWeight

  return (
    <Form
      variant="panel"
      onSubmit={() => {
        const valid = startWeight !== undefined && goalWeight !== undefined && !tooHigh
        setRejected(!valid)
        if (!valid) return
        void submit(async () => {
          if ((await saveWeightGoal(today, startWeight, goalWeight)) === 'goal too high')
            throw new ApiFailure(TOO_HIGH)
        })
      }}
    >
      <FormHeading>Start and goal</FormHeading>
      <FieldGrid>
        <TextField
          inputMode="decimal"
          label="Starting weight (lb)"
          value={startText}
          error={rejected && startWeight === undefined ? POUNDS_MESSAGE : undefined}
          disabled={pending}
          onChange={setStartText}
        />
        <TextField
          inputMode="decimal"
          label="Goal weight (lb)"
          value={goalText}
          error={
            rejected && goalWeight === undefined
              ? POUNDS_MESSAGE
              : rejected && tooHigh
                ? TOO_HIGH
                : undefined
          }
          disabled={pending}
          onChange={setGoalText}
        />
      </FieldGrid>
      {error && <Alert>{error}</Alert>}
      <Button
        type="submit"
        pending={pending}
        disabled={start !== undefined && startWeight === start && goalWeight === goal}
      >
        Save start and goal
      </Button>
    </Form>
  )
}
