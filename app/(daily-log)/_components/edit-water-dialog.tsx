import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { DecimalField } from '../../_shared/_components/decimal-field'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { formatTime } from '../_lib/format'
import { useSubmission } from '../_lib/use-submission'
import { WATER_AMOUNT_MESSAGE, parseWaterAmount } from '../_lib/water'
import type { WaterEntry } from '../_lib/water-entry.model'
import { editWater } from '../_lib/water-requests'

type EditWaterDialogProps = {
  entry: WaterEntry
  onDismiss: (outdated: boolean) => void
  onDelete: (outdated: boolean) => void
  onEdited: (entry: WaterEntry) => void
}

export function EditWaterDialog({ entry, onDismiss, onDelete, onEdited }: EditWaterDialogProps) {
  const [text, setText] = useState(String(entry.amount))
  const [rejected, setRejected] = useState(false)
  const { pending, failed, submit } = useSubmission()
  const typed = parseWaterAmount(text)

  return (
    <Dialog
      title="Edit water"
      description={`Logged at ${formatTime(entry.loggedAt)}`}
      pending={pending}
      onDismiss={() => onDismiss(failed)}
      onSubmit={() => {
        setRejected(typed === undefined)
        if (typed !== undefined) void submit(async () => onEdited(await editWater(entry.id, typed)))
      }}
    >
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
          Save
        </Button>
      </DialogActions>
      <Button variant="danger" disabled={pending} onClick={() => onDelete(failed)}>
        Delete
      </Button>
    </Dialog>
  )
}
