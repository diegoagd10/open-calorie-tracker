import { useSubmission } from '../../_shared/_lib/use-submission'
import { addWater } from '../_lib/water-requests'
import { AmountDialog } from './amount-dialog'

type AddWaterDialogProps = { onClose: () => void }

export function AddWaterDialog({ onClose }: AddWaterDialogProps) {
  const { pending, failed, submit, dismiss } = useSubmission(onClose)
  return (
    <AmountDialog
      title="Another amount"
      description="It’s logged at the current time."
      action="Add"
      pending={pending}
      failed={failed}
      onDismiss={dismiss}
      onSubmit={(amount) =>
        void submit(async (requestId) => {
          await addWater(requestId, amount)
        })
      }
    />
  )
}
