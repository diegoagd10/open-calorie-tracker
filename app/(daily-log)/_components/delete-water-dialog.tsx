import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { formatAmount, formatTime } from '../_lib/format'
import { useSubmission } from '../_lib/use-submission'
import type { WaterEntry } from '../_lib/water-entry.model'
import { deleteWater } from '../_lib/water-requests'

type DeleteWaterDialogProps = {
  entry: WaterEntry
  onDismiss: (outdated: boolean) => void
  onDeleted: () => void
}

export function DeleteWaterDialog({ entry, onDismiss, onDeleted }: DeleteWaterDialogProps) {
  const { pending, failed, submit } = useSubmission()

  return (
    <Dialog
      role="alertdialog"
      title="Delete this entry?"
      description={`${formatAmount(entry.amount)} of water, logged at ${formatTime(entry.loggedAt)}. This can’t be undone.`}
      pending={pending}
      onDismiss={() => onDismiss(failed)}
      onSubmit={() =>
        submit(async () => {
          await deleteWater(entry.id)
          onDeleted()
        })
      }
    >
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
      <DialogActions>
        <Button variant="secondary" disabled={pending} onClick={() => onDismiss(failed)}>
          Keep it
        </Button>
        <Button type="submit" variant="danger" pending={pending}>
          Delete
        </Button>
      </DialogActions>
    </Dialog>
  )
}
