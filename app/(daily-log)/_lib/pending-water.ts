import { allPending, dropPending, isPending, keepPending } from '../../_shared/_lib/pending'
import { PendingRemoval } from './pending-removal.model'
import { PendingTap } from './pending-tap.model'

const TAP = 'water-tap'
const REMOVAL = 'water-removal'

export const pendingTaps = (): PendingTap[] =>
  allPending(TAP).flatMap((text) => {
    try {
      return [PendingTap.parse(JSON.parse(text))]
    } catch {
      return []
    }
  })

export const keepTap = (tap: PendingTap): void =>
  keepPending(TAP, tap.requestId, JSON.stringify(tap))

export const dropTap = (requestId: string): void => dropPending(TAP, requestId)

export const pendingRemovals = (): PendingRemoval[] =>
  allPending(REMOVAL).flatMap((text) => {
    try {
      return [PendingRemoval.parse(JSON.parse(text))]
    } catch {
      return []
    }
  })

export const keepRemoval = (removal: PendingRemoval): void =>
  keepPending(REMOVAL, removal.requestId, JSON.stringify(removal))

export const isRemovalPending = (requestId: string): boolean => isPending(REMOVAL, requestId)

export const dropRemovalFromDevice = (requestId: string): void => dropPending(REMOVAL, requestId)
