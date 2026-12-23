import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { DecimalField } from '../../_shared/_components/decimal-field'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { WATER_AMOUNT_MESSAGE, parseWaterAmount } from '../_lib/water'

type AmountDialogProps = {
  title: string
  description: string
  action: string
  amount?: number
  pending: boolean
  failed: boolean
  onDismiss: () => void
  onSubmit: (amount: number) => void
  onDelete?: () => void
}

export function AmountDialog({
  title,
  description,
  action,
  amount,
  pending,
  failed,
  onDismiss,
  onSubmit,
  onDelete,
}: AmountDialogProps) {
  const [text, setText] = useState(String(amount ?? ''))
  const [rejected, setRejected] = useState(false)
  const typed = parseWaterAmount(text)

  return (
    <Dialog
      title={title}
      description={description}
      pending={pending}
      onDismiss={onDismiss}
      onSubmit={() => {
        setRejected(typed === undefined)
        if (typed !== undefined) onSubmit(typed)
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
        <Button variant="secondary" disabled={pending} onClick={onDismiss}>
          Cancel
        </Button>
        <Button type="submit" pending={pending}>
          {action}
        </Button>
      </DialogActions>
      {onDelete && (
        <Button variant="danger" disabled={pending} onClick={onDelete}>
          Delete
        </Button>
      )}
    </Dialog>
  )
}
