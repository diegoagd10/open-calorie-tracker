import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { startTransition, useEffectEvent, useLayoutEffect, useState } from 'react'
import type { Day } from '../../_shared/_lib/day.model'
import { dateIn } from '../../_shared/_lib/follow-today'
import type { WaterEntry } from './api/models'
import type { PendingRemoval } from './pending-removal.model'
import type { PendingTap } from './pending-tap.model'
import {
  dropRemovalFromDevice,
  dropTap,
  isRemovalPending,
  keepRemoval,
  keepTap,
  pendingRemovals,
  pendingTaps,
} from './pending-water'
import { totalWater } from './water'
import type { WaterLog, WaterRow, WaterTap } from './water-log.model'
import { addWater, deleteWater } from './water-requests'

const UNDO_MS = 5000
const COUNTED = new Set<WaterRow['state']>(['saved', 'saving', 'not-deleted'])

export const useWaterLog = (entries: WaterEntry[], day: Day): WaterLog => {
  const router = useRouter()
  const [taps, setTaps] = useState<WaterTap[]>([])
  const [removals, setRemovals] = useState<PendingRemoval[]>([])

  const changeTap = (next: WaterTap): void =>
    setTaps((all) => [...all.filter(({ requestId }) => requestId !== next.requestId), next])

  const save = async (pending: PendingTap): Promise<void> => {
    const { requestId, amount, container, tap } = pending
    const drink = { requestId, amount, container, tap }
    const saving = { ...drink, failed: false, entry: undefined, listed: false }
    keepTap({ ...drink, failed: false })
    changeTap(saving)
    try {
      const saved = {
        ...saving,
        entry: await addWater(requestId, {
          amount,
          tap,
          ...(container && { containerId: container.id }),
        }),
      }
      dropTap(requestId)
      changeTap(saved)
      startTransition(() => {
        router.refresh()
        changeTap({ ...saved, listed: tap.date === day.date })
      })
    } catch (failure) {
      Sentry.captureException(failure)
      keepTap({ ...drink, failed: true })
      changeTap({ ...saving, failed: true })
    }
  }

  const changeRemoval = (next: PendingRemoval): void => {
    keepRemoval(next)
    setRemovals((all) => [...all.filter(({ entry }) => entry.id !== next.entry.id), next])
  }

  const dropRemoval = (removal: PendingRemoval): void => {
    dropRemovalFromDevice(removal.requestId)
    setRemovals((all) => all.filter(({ requestId }) => requestId !== removal.requestId))
  }

  const erase = async (removal: PendingRemoval): Promise<void> => {
    changeRemoval({ ...removal, sent: true, failed: false })
    try {
      await deleteWater(removal.requestId, removal.entry.id)
      startTransition(() => {
        router.refresh()
        dropRemoval(removal)
      })
    } catch (failure) {
      Sentry.captureException(failure)
      changeRemoval({ ...removal, sent: true, failed: true })
    }
  }

  const eraseAfterUndo = (removal: PendingRemoval): void => {
    const left = Math.min(Math.max(removal.undoUntil - Date.now(), 0), UNDO_MS)
    changeRemoval(removal)
    window.setTimeout(() => {
      if (isRemovalPending(removal.requestId)) void erase(removal)
      else dropRemoval(removal)
    }, left)
  }

  const restore = useEffectEvent(() => {
    for (const pending of pendingTaps()) {
      if (pending.failed) changeTap({ ...pending, entry: undefined, listed: false })
      else void save(pending)
    }
    for (const removal of pendingRemovals()) {
      if (!removal.sent) eraseAfterUndo(removal)
      else if (removal.failed) changeRemoval(removal)
      else void erase(removal)
    }
  })
  // oxlint-disable-next-line react/set-state-in-effect
  useLayoutEffect(() => restore(), [])

  const entryRow = ({ container = null, ...listed }: PendingRemoval['entry']): WaterRow => {
    const entry = { ...listed, container }
    const removal = removals.find((item) => item.entry.id === entry.id)
    return {
      key: taps.find((tap) => tap.entry?.id === entry.id)?.requestId ?? String(entry.id),
      amount: entry.amount,
      container,
      loggedAt: entry.loggedAt,
      timeZone: day.timeZone,
      today: dateIn(new Date(entry.loggedAt), day.timeZone) === day.date,
      state: !removal
        ? 'saved'
        : removal.failed
          ? 'not-deleted'
          : removal.sent
            ? 'deleting'
            : 'removed',
      entry,
      retry: () => removal && void erase(removal),
      dismiss: () => undefined,
      undo: () => removal && dropRemoval(removal),
    }
  }
  const listedIds = new Set<number | undefined>(entries.map(({ id }) => id))
  const unlisted = removals.map(({ entry }) => entry).filter(({ id }) => !listedIds.has(id))
  const tapRows = taps
    .filter(({ listed, entry }) => !listed && !listedIds.has(entry?.id))
    .toSorted((one, other) => one.tap.at.localeCompare(other.tap.at))
    .map((pending): WaterRow => {
      const today = pending.tap.date === day.date
      return {
        key: pending.requestId,
        amount: pending.amount,
        container: pending.container ?? null,
        loggedAt: pending.tap.at,
        timeZone: pending.tap.timeZone,
        today,
        state: pending.failed ? 'not-saved' : pending.entry ? 'saved' : 'saving',
        entry: today ? pending.entry : undefined,
        retry: () => void save(pending),
        dismiss: () => {
          dropTap(pending.requestId)
          startTransition(() => {
            router.refresh()
            setTaps((all) => all.filter(({ requestId }) => requestId !== pending.requestId))
          })
        },
        undo: () => undefined,
      }
    })
  const rows = [...[...entries, ...unlisted].toReversed().map(entryRow), ...tapRows].reverse()
  const total = totalWater(
    rows.filter(({ state, today }) => today && COUNTED.has(state)).map(({ amount }) => amount),
  )

  return {
    rows,
    total,
    add: (drink) =>
      void save({
        requestId: crypto.randomUUID(),
        ...drink,
        tap: { at: new Date().toISOString(), ...day },
        failed: false,
      }),
    remove: (entry) =>
      eraseAfterUndo({
        requestId: crypto.randomUUID(),
        entry,
        undoUntil: Date.now() + UNDO_MS,
        sent: false,
        failed: false,
      }),
  }
}
