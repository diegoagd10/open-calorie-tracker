import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { ContainerPicker } from '../../_shared/_components/container-picker'
import { TextField } from '../../_shared/_components/decimal-field'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { FieldGrid } from '../../_shared/_components/form'
import { ApiFailure } from '../../_shared/_lib/api-failure'
import { useSubmission } from '../../_shared/_lib/use-submission'
import {
  WATER_AMOUNT_MESSAGE,
  formatAmount,
  parseWaterAmount,
} from '../../_shared/_lib/water-amount'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import { deleteContainer, saveContainer } from '../_lib/containers-actions'

const LONGEST_NAME = 20
const SHAPES = [
  { value: 'bottle', label: 'Bottle', shape: 'bottle', size: 16 },
  { value: 'flask', label: 'Flask', shape: 'flask', size: 24 },
  { value: 'glass', label: 'Glass', shape: 'glass', size: 8 },
  { value: 'mug', label: 'Mug', shape: 'mug', size: 8 },
  { value: 'jug', label: 'Jug', shape: 'jug', size: 100 },
]

type ContainerDialogProps = { container: WaterContainer | undefined; onClose: () => void }

export function ContainerDialog({ container, onClose }: ContainerDialogProps) {
  const { pending, error, submit, dismiss } = useSubmission(onClose)
  const [newId] = useState(() => crypto.randomUUID())
  const [shape, setShape] = useState(container?.shape ?? 'bottle')
  const [typedName, setName] = useState(container?.name ?? '')
  const [text, setText] = useState(container ? String(container.size) : '')
  const [rejected, setRejected] = useState(false)
  const name = typedName.trim()
  const size = parseWaterAmount(text)

  return (
    <Dialog
      title={container ? 'Edit container' : 'New container'}
      description={
        container
          ? `${container.name}, ${formatAmount(container.size)}`
          : 'It shows up on your water page.'
      }
      pending={pending}
      onDismiss={dismiss}
      onSubmit={() => {
        const problem = size === undefined || name === ''
        setRejected(problem)
        if (problem) return
        void submit(async () => {
          const answer = await saveContainer(container?.id ?? newId, { name, shape, size })
          if (answer === 'name taken')
            throw new ApiFailure(`You already have a container named ${name}.`)
        })
      }}
    >
      <ContainerPicker
        label="Shape"
        options={SHAPES}
        value={shape}
        disabled={pending}
        onChange={setShape}
      />
      <FieldGrid>
        <TextField
          inputMode="text"
          label="Name"
          maxLength={LONGEST_NAME}
          value={typedName}
          error={rejected && name === '' ? 'Enter a name.' : undefined}
          disabled={pending}
          onChange={setName}
        />
        <TextField
          inputMode="decimal"
          label="Size (fl oz)"
          value={text}
          error={rejected && size === undefined ? WATER_AMOUNT_MESSAGE : undefined}
          disabled={pending}
          onChange={setText}
        />
      </FieldGrid>
      {error && <Alert>{error}</Alert>}
      <DialogActions>
        <Button variant="secondary" disabled={pending} onClick={dismiss}>
          Cancel
        </Button>
        <Button type="submit" pending={pending}>
          Save
        </Button>
      </DialogActions>
      {container && (
        <Button
          variant="danger"
          disabled={pending}
          onClick={() => void submit(() => deleteContainer(container.id))}
        >
          Delete container
        </Button>
      )}
    </Dialog>
  )
}
