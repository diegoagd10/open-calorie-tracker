import * as Sentry from '@sentry/nextjs'
import { startTransition, useEffectEvent, useLayoutEffect, useState } from 'react'
import type { PendingWeighIn } from '../../_shared/_lib/pending-weigh-in.model'
import { dropWeighIn, keepWeighIn, pendingWeighIns } from '../../_shared/_lib/pending-weigh-ins'
import { logWeighIn } from '../../_shared/_lib/weigh-in-actions'
import { formatDate } from './format'
import type { ShownWeighIn, WeighInToday } from './use-weigh-in.model'

const MESSAGE_MS = 5000

export const useWeighIn = (shownDate: string, today: string): WeighInToday => {
  const [shown, setShown] = useState<ShownWeighIn[]>([])

  const hide = (hidden: PendingWeighIn): void =>
    setShown((all) =>
      all.filter(({ date, weight }) => date !== hidden.date || weight !== hidden.weight),
    )
  const show = (next: ShownWeighIn): void =>
    setShown((all) => [...all.filter(({ date }) => date !== next.date), next])

  const send = async (weighIn: PendingWeighIn): Promise<void> => {
    try {
      await logWeighIn(weighIn.date, weighIn.weight)
      const kept = pendingWeighIns().find(({ date }) => date === weighIn.date)
      if (!kept || kept.weight === weighIn.weight) dropWeighIn(weighIn.date)
      show({ ...weighIn, state: 'saved' })
      window.setTimeout(() => hide(weighIn), MESSAGE_MS)
    } catch (failure) {
      Sentry.captureException(failure)
      show({ ...weighIn, state: 'failed' })
    }
  }
  const save = (weighIn: PendingWeighIn): void => {
    keepWeighIn(weighIn)
    show({ ...weighIn, state: 'saving' })
    void send(weighIn)
  }
  const resume = useEffectEvent(() => {
    for (const weighIn of pendingWeighIns()) startTransition(() => send(weighIn))
  })
  useLayoutEffect(() => resume(), [])

  return {
    save: (weight) => save({ date: shownDate, weight }),
    messages: shown.map(({ date, weight, state }) => {
      const failed = state === 'failed'
      const day = date === today ? 'as today’s weight' : `for ${formatDate(date)}`
      return {
        key: `weight ${date}`,
        text: failed
          ? `${weight} lb was not saved`
          : `${state === 'saved' ? 'Saved' : 'Saving'} ${weight} lb ${day}`,
        failed,
        onUndo: undefined,
        onRetry: failed ? () => save({ date, weight }) : undefined,
        onDismiss: failed
          ? () => {
              dropWeighIn(date)
              hide({ date, weight })
            }
          : undefined,
      }
    }),
  }
}
