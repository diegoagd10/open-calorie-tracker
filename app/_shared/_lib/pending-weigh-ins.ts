import { allPending, dropPending, keepPending } from './pending'
import { PendingWeighIn } from './pending-weigh-in.model'

const WEIGH_IN = 'weigh-in'

export const pendingWeighIns = (): PendingWeighIn[] =>
  allPending(WEIGH_IN).flatMap((text) => {
    try {
      return [PendingWeighIn.parse(JSON.parse(text))]
    } catch {
      return []
    }
  })

export const keepWeighIn = ({ date, weight }: PendingWeighIn): void =>
  keepPending(WEIGH_IN, date, JSON.stringify({ date, weight }))

export const dropWeighIn = (date: string): void => dropPending(WEIGH_IN, date)
