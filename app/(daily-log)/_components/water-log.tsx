'use client'

import { useState } from 'react'
import { ContainerCards } from '../../_shared/_components/container-cards'
import { EntryList } from '../../_shared/_components/entry-list'
import { GoalProgress } from '../../_shared/_components/goal-progress'
import type { Day } from '../../_shared/_lib/day.model'
import { formatAmount } from '../../_shared/_lib/water-amount'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import type { WaterEntry } from '../_lib/api/models'
import { formatTime, formatTimeOn } from '../_lib/format'
import { useWaterLog } from '../_lib/use-water-log'
import { DAILY_WATER_GOAL, totalWater } from '../_lib/water'
import { EditWaterDialog } from './edit-water-dialog'

type WaterLogProps = { entries: WaterEntry[]; containers: WaterContainer[]; day: Day }

export function WaterLog({ entries, containers, day }: WaterLogProps) {
  const { rows, total, add, remove } = useWaterLog(entries, day)
  const [editing, setEditing] = useState<WaterEntry>()
  const [first] = containers
  const left = totalWater([DAILY_WATER_GOAL, -total])
  const counted = rows.filter(({ today, state }) => today && state !== 'removed')

  return (
    <>
      <GoalProgress
        label="Water"
        value={total}
        goal={DAILY_WATER_GOAL}
        unit="fl oz"
        hint={
          left <= 0
            ? 'Goal reached'
            : `${formatAmount(left)} to go${first ? `, about ${Math.ceil(left / first.size)} × ${first.name}` : ''}`
        }
      />
      <ContainerCards
        containers={containers.map((container) => ({
          ...container,
          count: counted.filter((row) => row.container?.name === container.name).length,
        }))}
        onAdd={({ size, ...container }) => add({ amount: size, container })}
      />
      <EntryList
        label="Water you drank"
        empty="No water logged on this day."
        entries={rows.map((row) => {
          const { key, amount, container, loggedAt, timeZone, today, state, entry } = row
          const size = containers.find(({ name }) => name === container?.name)?.size ?? amount
          const saved = state === 'saved' ? entry : undefined
          return {
            key,
            title: container?.name ?? 'Water',
            amount: formatAmount(amount),
            time: (today ? formatTime : formatTimeOn)(loggedAt, timeZone),
            note: {
              saved: today ? '' : 'Saved',
              saving: 'Saving…',
              'not-saved': 'Not saved',
              removed: '',
              deleting: '',
              'not-deleted': 'Not deleted',
            }[state],
            removed: state === 'removed' || state === 'deleting',
            art: { shape: container?.shape ?? 'glass', size, level: amount / size },
            onEdit: saved && ((): void => setEditing(saved)),
            onDelete: saved && ((): void => remove(saved)),
            onRetry: state === 'not-saved' || state === 'not-deleted' ? row.retry : undefined,
            onDismiss: state === 'not-saved' ? row.dismiss : undefined,
            onUndo: state === 'removed' ? row.undo : undefined,
          }
        })}
      />
      {editing && (
        <EditWaterDialog
          entry={editing}
          containers={containers}
          timeZone={day.timeZone}
          onClose={() => setEditing(undefined)}
        />
      )}
    </>
  )
}
