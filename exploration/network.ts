import type { Choose } from './scenario.model.ts'

const OUTCOMES = ['answered', 'answer lost', 'request lost'] as const

class NetworkFailure extends TypeError {}

let choose: Choose | undefined
export const explored = new Set<string>()

export const connect = (next: Choose): void => {
  choose = next
}

export const overNetwork = async <Answer>(
  change: string,
  answer: () => Promise<Answer>,
): Promise<Answer> => {
  if (!choose) throw new Error('Start the scenario before calling the app')
  explored.add(change)
  const outcome = choose(change, OUTCOMES)
  if (outcome === 'request lost') throw new NetworkFailure('Failed to fetch')
  const answered = await answer()
  if (outcome === 'answer lost') throw new NetworkFailure('Failed to fetch')
  return answered
}

export const succeeds = async (request: Promise<unknown>): Promise<boolean> => {
  const { ApiFailure } = await import('../app/_shared/_lib/api-failure.ts')
  try {
    await request
    return true
  } catch (error) {
    if (error instanceof NetworkFailure || error instanceof ApiFailure) return false
    throw error
  }
}
