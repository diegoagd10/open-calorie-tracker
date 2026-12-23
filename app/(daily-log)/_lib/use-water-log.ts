import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { startTransition, useState } from 'react'
import type { WaterEntry } from './api/models'
import { totalWater } from './water'
import type { WaterLog, WaterRemoval, WaterRow, WaterTap } from './water-log.model'
import { addWater, deleteWater } from './water-requests'

const UNDO_MS = 5000
const COUNTED = new Set<WaterRow['state']>(['saved', 'saving', 'not-deleted'])

export const useWaterLog = (entries: WaterEntry[]): WaterLog => {
  const router = useRouter()
  const [taps, setTaps] = useState<WaterTap[]>([])
  const [removals, setRemovals] = useState<WaterRemoval[]>([])

  const save = async (tap: WaterTap): Promise<void> => {
    const change = (next: WaterTap): void =>
      setTaps((all) => [...all.filter(({ requestId }) => requestId !== tap.requestId), next])
    change(tap)
    try {
      const saved = { ...tap, entry: await addWater(tap.requestId, tap.amount) }
      change(saved)
      startTransition(() => {
        router.refresh()
        change({ ...saved, listed: true })
      })
    } catch (failure) {
      Sentry.captureException(failure)
      change({ ...tap, failed: true })
    }
  }

  const drop = (id: number): void => setRemovals((all) => all.filter((item) => item.id !== id))

  const erase = async (removal: WaterRemoval): Promise<void> => {
    const change = (state: WaterRemoval['state']): void =>
      setRemovals((all) => [...all.filter(({ id }) => id !== removal.id), { ...removal, state }])
    change('deleting')
    try {
      await deleteWater(removal.requestId, removal.id)
      startTransition(() => {
        router.refresh()
        drop(removal.id)
      })
    } catch (failure) {
      Sentry.captureException(failure)
      change('failed')
    }
  }

  const entryRows = entries.toReversed().map((entry): WaterRow => {
    const removal = removals.find(({ id }) => id === entry.id)
    const state = !removal
      ? 'saved'
      : removal.state === 'waiting'
        ? 'removed'
        : removal.state === 'deleting'
          ? 'deleting'
          : 'not-deleted'
    return {
      key: taps.find((tap) => tap.entry?.id === entry.id)?.requestId ?? String(entry.id),
      amount: entry.amount,
      loggedAt: entry.loggedAt,
      state,
      entry,
      retry: () => removal && void erase(removal),
      dismiss: () => undefined,
      undo: () => {
        window.clearTimeout(removal?.timer)
        drop(entry.id)
      },
    }
  })
  const tapRows = taps
    .filter(({ listed, entry }) => !listed && !entries.some(({ id }) => id === entry?.id))
    .toSorted((one, other) => one.loggedAt.localeCompare(other.loggedAt))
    .map((tap): WaterRow => ({
      key: tap.requestId,
      amount: tap.amount,
      loggedAt: tap.loggedAt,
      state: tap.failed ? 'not-saved' : tap.entry ? 'saved' : 'saving',
      entry: tap.entry,
      retry: () => void save({ ...tap, failed: false }),
      dismiss: () =>
        startTransition(() => {
          router.refresh()
          setTaps((all) => all.filter(({ requestId }) => requestId !== tap.requestId))
        }),
      undo: () => undefined,
    }))
  const rows = [...entryRows, ...tapRows].reverse()
  const totalOf = (some: WaterRow[]): number =>
    totalWater(some.filter(({ state }) => COUNTED.has(state)).map(({ amount }) => amount))

  return {
    rows,
    soFar: rows.map((_, index) => totalOf(rows.slice(index))),
    total: totalOf(rows),
    add: (amount) =>
      void save({
        requestId: crypto.randomUUID(),
        amount,
        loggedAt: new Date().toISOString(),
        failed: false,
        entry: undefined,
        listed: false,
      }),
    remove: (id) => {
      const removal = { id, requestId: crypto.randomUUID() }
      const timer = window.setTimeout(
        () => void erase({ ...removal, timer, state: 'deleting' }),
        UNDO_MS,
      )
      setRemovals((all) => [
        ...all.filter((item) => item.id !== id),
        { ...removal, timer, state: 'waiting' },
      ])
    },
  }
}
