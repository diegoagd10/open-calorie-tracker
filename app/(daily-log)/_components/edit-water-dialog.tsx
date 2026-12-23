import { useSubmission } from '../../_shared/_lib/use-submission'
import type { WaterEntry } from '../_lib/api/models'
import { formatTime } from '../_lib/format'
import { editWater } from '../_lib/water-requests'
import { AmountDialog } from './amount-dialog'

type EditWaterDialogProps = {
  entry: WaterEntry
  timeZone: string
  onClose: () => void
  onDelete: () => void
}

export function EditWaterDialog({ entry, timeZone, onClose, onDelete }: EditWaterDialogProps) {
  const { pending, failed, submit, dismiss } = useSubmission(onClose)
  return (
    <AmountDialog
      title="Edit water"
      description={`Logged at ${formatTime(entry.loggedAt, timeZone)}`}
      action="Save"
      amount={entry.amount}
      pending={pending}
      failed={failed}
      onDismiss={dismiss}
      onSubmit={(amount) =>
        void submit(async (requestId) => {
          await editWater(requestId, entry.id, amount)
        })
      }
      onDelete={() => {
        onDelete()
        dismiss()
      }}
    />
  )
}
