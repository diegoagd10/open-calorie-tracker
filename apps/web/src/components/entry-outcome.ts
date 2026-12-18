import type { SaveResult } from '@/lib/save-action'
import { type Outcome, logInAgain } from './requests'

type EntryResult<T> = SaveResult<T, 'gone' | 'deleted'>

export const outcomeOf = async <T>(
  call: () => Promise<EntryResult<T>>,
): Promise<{ outcome: Outcome; value?: T }> => {
  const result = await call().catch((): EntryResult<T> => ({ status: 'failed' }))
  if (result.status === 'saved') return { outcome: 'saved', value: result.value }
  if (result.status === 'unauthorized') logInAgain()
  return { outcome: result.status === 'invalid' ? 'failed' : result.status }
}
