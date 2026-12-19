import { sessionToken } from '@/lib/session'

export type SaveResult<T, R extends string = never> =
  | { status: 'saved'; value: T }
  | { status: 'invalid' | 'unauthorized' | 'failed' | R }

export const positiveId = (id: unknown) =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0
    ? ({ success: true, data: String(id) } as const)
    : ({ success: false } as const)

export const saveAction = async <I, T, R extends string = never>(
  input: { success: true; data: I } | { success: false },
  send: (update: I, token: string) => Promise<Response>,
  refusals: Readonly<Partial<Record<number, R>>> = {},
): Promise<SaveResult<T, R>> => {
  if (!input.success) return { status: 'invalid' }
  const token = await sessionToken()
  if (token === undefined) return { status: 'unauthorized' }
  try {
    const response = await send(input.data, token)
    const refusal = refusals[response.status]
    if (refusal !== undefined) return { status: refusal }
    if (response.status === 401) return { status: 'unauthorized' }
    if (response.status === 400) return { status: 'invalid' }
    if (!response.ok) return { status: 'failed' }
    const value: unknown = response.status === 204 ? undefined : await response.json()
    return { status: 'saved', value: value as T }
  } catch {
    return { status: 'failed' }
  }
}
