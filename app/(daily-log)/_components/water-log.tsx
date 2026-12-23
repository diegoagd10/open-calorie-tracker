'use client'

import { useState } from 'react'
import { Button, ChoiceButton } from '../../_shared/_components/button'
import { Columns } from '../../_shared/_components/columns'
import { EntryList } from '../../_shared/_components/entry-list'
import { GoalProgress } from '../../_shared/_components/goal-progress'
import { QuickActions } from '../../_shared/_components/quick-actions'
import type { Day } from '../../_shared/_lib/day.model'
import type { WaterEntry } from '../_lib/api/models'
import { formatAmount, formatTime, formatTimeOn } from '../_lib/format'
import { useWaterLog } from '../_lib/use-water-log'
import { DAILY_WATER_GOAL, WATER_PRESETS } from '../_lib/water'
import { AddWaterDialog } from './add-water-dialog'
import { EditWaterDialog } from './edit-water-dialog'

type WaterLogProps = { entries: WaterEntry[]; day: Day }

export function WaterLog({ entries, day }: WaterLogProps) {
  const { rows, soFar, total, add, remove } = useWaterLog(entries, day)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<WaterEntry>()

  return (
    <Columns>
      <QuickActions
        summary={<GoalProgress label="Water" value={total} goal={DAILY_WATER_GOAL} unit="fl oz" />}
        choices={WATER_PRESETS.map(({ name, icon, amount }) => (
          <ChoiceButton
            key={name}
            label={name}
            detail={formatAmount(amount)}
            icon={icon}
            onClick={() => add(amount)}
          />
        ))}
        other={
          <Button variant="secondary" icon="add" onClick={() => setAdding(true)}>
            Other amount
          </Button>
        }
      />
      <EntryList
        title="Today"
        label="Entries"
        empty="No entries today"
        entries={rows.map(
          (
            { key, amount, loggedAt, timeZone, today, state, entry, retry, dismiss, undo },
            index,
          ) => ({
            key,
            title: 'Water',
            value: formatAmount(amount),
            time: (today ? formatTime : formatTimeOn)(loggedAt, timeZone),
            note: {
              saved: today ? `${soFar[index]} so far` : 'Saved',
              saving: 'Saving…',
              'not-saved': 'Not saved',
              removed: '',
              deleting: '',
              'not-deleted': 'Not deleted',
            }[state],
            removed: state === 'removed' || state === 'deleting',
            onOpen: entry && (() => setEditing(entry)),
            onRetry: state === 'not-saved' || state === 'not-deleted' ? retry : undefined,
            onDismiss: state === 'not-saved' ? dismiss : undefined,
            onUndo: state === 'removed' ? undo : undefined,
          }),
        )}
      />
      {adding && <AddWaterDialog day={day} onClose={() => setAdding(false)} />}
      {editing && (
        <EditWaterDialog
          entry={editing}
          timeZone={day.timeZone}
          onClose={() => setEditing(undefined)}
          onDelete={() => remove(editing)}
        />
      )}
    </Columns>
  )
}
