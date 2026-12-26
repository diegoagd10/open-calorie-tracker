import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { startTransition, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { Meal } from './api/models'
import type { FoodChange, FoodChanges, FoodMessage } from './food-changes.model'
import { sendFood } from './food-requests'
import { dropFood, isFoodPending, keepFood, newPendingFood, pendingFood } from './pending-food'
import { undoTime } from './undo-time'
import type { PendingFood } from './pending-food.model'

const MESSAGE_MS = 8000

export const useFoodChanges = (meals: Meal[]): FoodChanges => {
  const router = useRouter()
  const [changes, setChanges] = useState<PendingFood[]>([])
  const [saved, setSaved] = useState<PendingFood>()
  const lastArrangement = useRef(Promise.resolve())

  const show = (next: PendingFood): void =>
    setChanges((all) =>
      all.some(({ requestId }) => requestId === next.requestId)
        ? all.map((one) => (one.requestId === next.requestId ? next : one))
        : [...all, next],
    )

  const drop = (pending: PendingFood): void => {
    dropFood(pending)
    setChanges((all) => all.filter(({ requestId }) => requestId !== pending.requestId))
  }

  const send = async (pending: PendingFood): Promise<void> => {
    const sending = { ...pending, sent: true, failed: false }
    keepFood(sending)
    show(sending)
    const before = lastArrangement.current
    const { promise, resolve } = Promise.withResolvers<void>()
    if (sending.arrangement) lastArrangement.current = promise
    try {
      if (sending.arrangement) await before
      await sendFood(sending)
      startTransition(() => {
        router.refresh()
        drop(sending)
        if (sending.arrangement) setSaved(sending)
      })
      window.setTimeout(
        () => setSaved((shown) => (shown === sending ? undefined : shown)),
        MESSAGE_MS,
      )
    } catch (failure) {
      Sentry.captureException(failure)
      const failed = { ...sending, failed: true }
      keepFood(failed)
      show(failed)
    }
    resolve()
  }

  const resume = (pending: PendingFood): void => {
    if (pending.failed) return show(pending)
    if (pending.sent) return void send(pending)
    show(pending)
    window.setTimeout(() => {
      if (isFoodPending(pending)) void send(pending)
      else drop(pending)
    }, undoTime(pending.undoUntil))
  }

  const start = (change: FoodChange): void => {
    changes.filter(({ newMeal }) => meals.some(({ id }) => id === newMeal?.id)).forEach(drop)
    resume(newPendingFood(change))
  }

  const restore = useEffectEvent(() => pendingFood().forEach(resume))
  useLayoutEffect(() => restore(), [])

  const dismiss = (pending: PendingFood): void =>
    startTransition(() => {
      router.refresh()
      drop(pending)
    })

  const waiting = changes.flatMap((pending): FoodMessage[] => {
    const { requestId, name, newMeal, arrangement, sent, failed } = pending
    if (newMeal || (sent && !failed)) return []
    return [
      {
        key: requestId,
        text: !failed
          ? `Deleted ${name}`
          : arrangement
            ? 'Your meals were not changed'
            : `${name} was not deleted`,
        failed,
        onUndo: failed ? undefined : () => drop(pending),
        onRetry: failed ? () => void send(pending) : undefined,
        onDismiss: failed ? () => dismiss(pending) : undefined,
      },
    ]
  })
  const { done, before, after } = saved?.arrangement ?? {}
  const undoable: FoodMessage[] =
    saved && done !== undefined && before && after
      ? [
          {
            key: saved.requestId,
            text: done,
            failed: false,
            onUndo: (): void => {
              setSaved(undefined)
              start({ name: saved.name, arrangement: { before: after, after: before } })
            },
            onRetry: undefined,
            onDismiss: undefined,
          },
        ]
      : []

  return {
    changes,
    messages: [...waiting, ...undoable],
    start,
    retry: (pending) => void send(pending),
    dismiss,
  }
}
