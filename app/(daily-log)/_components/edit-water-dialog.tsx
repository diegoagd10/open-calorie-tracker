import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { ContainerPicker, PortionPicker } from '../../_shared/_components/container-picker'
import { TextField, TimeField } from '../../_shared/_components/decimal-field'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { FieldGrid } from '../../_shared/_components/form'
import { useSubmission } from '../../_shared/_lib/use-submission'
import {
  WATER_AMOUNT_MESSAGE,
  formatAmount,
  parseWaterAmount,
} from '../../_shared/_lib/water-amount'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import type { WaterEntry, WaterEntryEdit } from '../_lib/api/models'
import { atClockTime, clockTime, isStillToCome } from '../_lib/clock-time'
import { formatTime } from '../_lib/format'
import { editWater } from '../_lib/water-requests'

const PORTIONS = [
  { label: 'All of it', share: 1 },
  { label: 'Half', share: 0.5 },
  { label: 'A quarter', share: 0.25 },
]
const AS_LOGGED = 'as logged'

type EditWaterDialogProps = {
  entry: WaterEntry
  containers: WaterContainer[]
  timeZone: string
  onClose: () => void
}

export function EditWaterDialog({ entry, containers, timeZone, onClose }: EditWaterDialogProps) {
  const { id, loggedAt, container: used } = entry
  const { pending, error, submit, dismiss } = useSubmission(onClose)
  const listed = containers.find(({ name, shape }) => name === used?.name && shape === used.shape)
  const before = listed?.id ?? (used ? AS_LOGGED : undefined)
  const [chosen, setChosen] = useState(before)
  const [text, setText] = useState(String(entry.amount))
  const [time, setTime] = useState(() => clockTime(loggedAt, timeZone))
  const [rejected, setRejected] = useState(false)
  const [sent, setSent] = useState<WaterEntryEdit>({})

  const container = containers.find((one) => one.id === chosen)
  const amount = parseWaterAmount(text)
  const moved =
    time === clockTime(loggedAt, timeZone) || time === ''
      ? undefined
      : atClockTime(loggedAt, timeZone, time)
  const timeProblem =
    time === ''
      ? 'Enter a time.'
      : moved === undefined
        ? undefined
        : clockTime(moved, timeZone) !== time
          ? 'The clocks skipped that time that day.'
          : isStillToCome(moved)
            ? 'That time is still to come.'
            : undefined
  const options = containers.map((one) => ({ ...one, value: one.id, label: one.name }))

  return (
    <Dialog
      title="Edit water"
      description={`${used?.name ?? 'Water'}, ${formatAmount(entry.amount)} at ${formatTime(loggedAt, timeZone)}`}
      pending={pending}
      onDismiss={dismiss}
      onSubmit={() => {
        const problem = amount === undefined || timeProblem !== undefined
        setRejected(problem)
        if (problem) return
        const edit = {
          amount,
          ...((moved ?? sent.loggedAt) !== undefined && { loggedAt: moved ?? loggedAt }),
          ...(container &&
            (chosen !== before || sent.containerId !== undefined) && { containerId: container.id }),
        }
        setSent({ ...sent, ...edit })
        void submit(async (requestId) => {
          await editWater(requestId, id, edit)
        })
      }}
    >
      {(options.length > 0 || used) && (
        <ContainerPicker
          label="Container"
          options={
            used && !listed && sent.containerId === undefined
              ? [
                  { value: AS_LOGGED, label: used.name, shape: used.shape, size: entry.amount },
                  ...options,
                ]
              : options
          }
          value={chosen}
          disabled={pending}
          onChange={(value) => {
            setChosen(value)
            setText(String(containers.find((one) => one.id === value)?.size ?? entry.amount))
          }}
        />
      )}
      <FieldGrid>
        <TextField
          inputMode="decimal"
          label="Amount (fl oz)"
          value={text}
          error={rejected && amount === undefined ? WATER_AMOUNT_MESSAGE : undefined}
          disabled={pending}
          onChange={setText}
        />
        <TimeField
          label="Time"
          value={time}
          error={rejected ? timeProblem : undefined}
          disabled={pending}
          onChange={setTime}
        />
      </FieldGrid>
      {container && (
        <PortionPicker
          label="How much of it"
          options={PORTIONS.map(({ label, share }) => ({
            label,
            value: String(Math.max(0.1, Math.round(container.size * share * 10) / 10)),
          }))}
          value={String(amount)}
          disabled={pending}
          onChange={setText}
        />
      )}
      {error && <Alert>{error}</Alert>}
      <DialogActions>
        <Button variant="secondary" disabled={pending} onClick={dismiss}>
          Cancel
        </Button>
        <Button type="submit" pending={pending}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  )
}
