import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button, ChoiceButton } from '../../_shared/_components/button'
import { DecimalField } from '../../_shared/_components/decimal-field'
import { Dialog, DialogActions, DialogChoices } from '../../_shared/_components/dialog'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { formatAmount } from '../_lib/format'
import { useSubmission } from '../_lib/use-submission'
import { WATER_AMOUNT_MESSAGE, WATER_PRESETS, parseWaterAmount } from '../_lib/water'
import type { WaterEntry } from '../_lib/water-entry.model'
import { addWater, editWater } from '../_lib/water-requests'

type AddWaterDialogProps = {
  onDismiss: (outdated: boolean) => void
  onAdded: (entry: WaterEntry) => void
}

export function AddWaterDialog({ onDismiss, onAdded }: AddWaterDialogProps) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [text, setText] = useState('')
  const [rejected, setRejected] = useState(false)
  const { pending, failed, submit } = useSubmission()
  const typed = parseWaterAmount(text)

  const add = (amount: number): Promise<void> =>
    submit(async () => {
      const saved = await addWater({ amount, requestId })
      onAdded(saved.amount === amount ? saved : await editWater(saved.id, amount))
    })

  return (
    <Dialog
      title="Add water"
      description="One tap logs it, or enter your own amount."
      pending={pending}
      onDismiss={() => onDismiss(failed)}
      onSubmit={() => {
        setRejected(typed === undefined)
        if (typed !== undefined) void add(typed)
      }}
    >
      <DialogChoices>
        {WATER_PRESETS.map(({ name, amount }) => (
          <ChoiceButton
            key={name}
            label={name}
            detail={formatAmount(amount)}
            pending={pending}
            onClick={() => add(amount)}
          />
        ))}
      </DialogChoices>
      <DecimalField
        label="Amount (fl oz)"
        value={text}
        error={rejected && typed === undefined ? WATER_AMOUNT_MESSAGE : undefined}
        disabled={pending}
        onChange={setText}
      />
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
      <DialogActions>
        <Button variant="secondary" disabled={pending} onClick={() => onDismiss(failed)}>
          Cancel
        </Button>
        <Button type="submit" pending={pending}>
          Add
        </Button>
      </DialogActions>
    </Dialog>
  )
}
