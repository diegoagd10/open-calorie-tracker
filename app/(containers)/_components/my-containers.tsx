'use client'

import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { ContainerList } from '../../_shared/_components/container-list'
import { FormActions } from '../../_shared/_components/form'
import { Note } from '../../_shared/_components/note'
import { useSubmission } from '../../_shared/_lib/use-submission'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import { orderContainers } from '../_lib/containers-actions'
import { ContainerDialog } from './container-dialog'

type MyContainersProps = { containers: WaterContainer[] }

export function MyContainers({ containers }: MyContainersProps) {
  const [open, setOpen] = useState<WaterContainer | 'new'>()
  const { pending, error, submit } = useSubmission(() => undefined)

  return (
    <>
      <ContainerList
        containers={containers}
        disabled={pending}
        onMove={(from, to) => {
          const ids = containers.map(({ id }) => id)
          ids.splice(to, 0, ...ids.splice(from, 1))
          void submit(() => orderContainers(ids))
        }}
        onEdit={setOpen}
      />
      {error && <Alert>{error}</Alert>}
      <FormActions>
        <Button icon="add" onClick={() => setOpen('new')}>
          Add container
        </Button>
      </FormActions>
      <Note>Changing or deleting one never changes water you already logged.</Note>
      {open && (
        <ContainerDialog
          container={open === 'new' ? undefined : open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  )
}
