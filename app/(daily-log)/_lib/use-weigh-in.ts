import * as Sentry from '@sentry/nextjs'
import { useState } from 'react'
import { logWeighIn } from '../../_shared/_lib/weigh-in-actions'
import type { WeighInToday } from './use-weigh-in.model'

const MESSAGE_MS = 5000

export const useWeighIn = (date: string): WeighInToday => {
  const [weight, setWeight] = useState<number>()
  const [state, setState] = useState<'saving' | 'saved' | 'failed'>('saving')

  const save = async (next: number): Promise<void> => {
    setWeight(next)
    setState('saving')
    try {
      await logWeighIn(date, next)
      setState('saved')
      window.setTimeout(
        () => setWeight((shown) => (shown === next ? undefined : shown)),
        MESSAGE_MS,
      )
    } catch (failure) {
      Sentry.captureException(failure)
      setState('failed')
    }
  }

  const failed = state === 'failed'
  return {
    save: (next) => void save(next),
    messages:
      weight === undefined
        ? []
        : [
            {
              key: 'weight',
              text: failed
                ? `${weight} lb was not saved`
                : `${state === 'saved' ? 'Saved' : 'Saving'} ${weight} lb as today’s weight`,
              failed,
              onUndo: undefined,
              onRetry: failed ? () => void save(weight) : undefined,
              onDismiss: failed ? () => setWeight(undefined) : undefined,
            },
          ],
  }
}
