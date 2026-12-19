export const logInAgain = () => window.location.assign('/login')

export type Outcome = 'saved' | 'deleted' | 'gone' | 'failed' | 'unauthorized'

export const sendRequest = async (
  url: string,
  body: unknown,
): Promise<{ outcome: Exclude<Outcome, 'deleted'>; response?: Response }> => {
  try {
    const response = await fetch(url, {
      method: 'PATCH',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.status === 401) {
      logInAgain()
      return { outcome: 'unauthorized' }
    }
    if (response.status === 404) return { outcome: 'gone' }
    return response.ok ? { outcome: 'saved', response } : { outcome: 'failed' }
  } catch {
    return { outcome: 'failed' }
  }
}
