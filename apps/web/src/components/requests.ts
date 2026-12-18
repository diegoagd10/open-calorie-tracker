import { useEffect } from 'react'
import { RequestError } from '@/lib/request-json'

export const logInAgain = () => window.location.assign('/login')

export const useLogInWhenExpired = (error: unknown) => {
  const expired = error instanceof RequestError && error.status === 401
  useEffect(() => {
    if (expired) logInAgain()
  }, [expired])
  return expired
}

export type Outcome = 'saved' | 'deleted' | 'gone' | 'failed' | 'unauthorized'

export const sendRequest = async (
  method: string,
  url: string,
  body?: unknown,
  { keepalive = false } = {},
): Promise<{ outcome: Outcome; response?: Response }> => {
  try {
    const response = await fetch(url, {
      method,
      keepalive,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    if (response.status === 401) {
      logInAgain()
      return { outcome: 'unauthorized' }
    }
    if (response.status === 410) return { outcome: 'deleted' }
    if (response.status === 404) return { outcome: 'gone' }
    return response.ok ? { outcome: 'saved', response } : { outcome: 'failed' }
  } catch {
    return { outcome: 'failed' }
  }
}
