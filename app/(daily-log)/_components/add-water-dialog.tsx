import type { Day } from '../../_shared/_lib/day.model'
import { useSubmission } from '../../_shared/_lib/use-submission'
import { addWater } from '../_lib/water-requests'
import { AmountDialog } from './amount-dialog'

type AddWaterDialogProps = { day: Day; onClose: () => void }

export function AddWaterDialog({ day, onClose }: AddWaterDialogProps) {
  const { pending, error, submit, dismiss } = useSubmission(onClose)
  return (
    <AmountDialog
      title="Another amount"
      description="It’s logged at the current time."
      action="Add"
      pending={pending}
      error={error}
      onDismiss={dismiss}
      onSubmit={(amount) =>
        void submit(async (requestId) => {
          await addWater(requestId, amount, { at: new Date().toISOString(), ...day })
        })
      }
    />
  )
}
