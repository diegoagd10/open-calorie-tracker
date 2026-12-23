import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { EntryList } from '../../_shared/_components/entry-list'
import { GoalProgress } from '../../_shared/_components/goal-progress'
import { Note } from '../../_shared/_components/note'
import { Stack } from '../../_shared/_components/stack'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import type { Day } from '../_lib/day.model'
import { formatAmount, formatTime } from '../_lib/format'
import type { OpenDialog } from '../_lib/open-dialog.model'
import { useWaterLog } from '../_lib/use-water-log'
import { DAILY_WATER_GOAL, totalWater } from '../_lib/water'
import { AddWaterDialog } from './add-water-dialog'
import { DeleteWaterDialog } from './delete-water-dialog'
import { EditWaterDialog } from './edit-water-dialog'

type WaterLogProps = { day: Day }

export function WaterLog({ day }: WaterLogProps) {
  const { entries, failed, reload, saved, removed } = useWaterLog(day)
  const [dialog, setDialog] = useState<OpenDialog>()

  if (failed)
    return (
      <Stack>
        <Alert>{GENERIC_ERROR_MESSAGE}</Alert>
        <Button variant="secondary" onClick={reload}>
          Try again
        </Button>
      </Stack>
    )
  if (!entries) return <Note>Loading…</Note>

  const dismiss = (outdated: boolean): void => {
    setDialog(undefined)
    if (outdated) reload()
  }

  return (
    <Stack>
      <GoalProgress
        label="Water"
        value={totalWater(entries.map(({ amount }) => amount))}
        goal={DAILY_WATER_GOAL}
        unit="fl oz"
        action={
          <Button icon="add" onClick={() => setDialog({ name: 'add' })}>
            Add water
          </Button>
        }
      />
      <EntryList
        label="Entries"
        empty="No entries today"
        entries={entries.map((entry) => ({
          id: entry.id,
          title: 'Water',
          value: formatAmount(entry.amount),
          time: formatTime(entry.loggedAt),
          onOpen: () => setDialog({ name: 'edit', entry }),
        }))}
      />
      {dialog?.name === 'add' && (
        <AddWaterDialog
          onDismiss={dismiss}
          onAdded={(entry) => {
            saved(entry)
            setDialog(undefined)
          }}
        />
      )}
      {dialog?.name === 'edit' && (
        <EditWaterDialog
          entry={dialog.entry}
          onDismiss={dismiss}
          onDelete={(outdated) => setDialog({ name: 'delete', entry: dialog.entry, outdated })}
          onEdited={(entry) => {
            saved(entry)
            setDialog(undefined)
          }}
        />
      )}
      {dialog?.name === 'delete' && (
        <DeleteWaterDialog
          entry={dialog.entry}
          onDismiss={(failed) => dismiss(failed || dialog.outdated)}
          onDeleted={() => {
            removed(dialog.entry.id)
            setDialog(undefined)
          }}
        />
      )}
    </Stack>
  )
}
