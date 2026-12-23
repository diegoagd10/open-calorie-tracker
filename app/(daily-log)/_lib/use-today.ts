import { useMemo, useSyncExternalStore } from 'react'
import type { Day } from './day.model'

const subscribe = (notify: () => void): (() => void) => {
  let timer: number
  const refresh = (): void => {
    window.clearTimeout(timer)
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    timer = window.setTimeout(refresh, midnight.getTime() - now.getTime())
    notify()
  }
  refresh()
  window.addEventListener('focus', refresh)
  window.addEventListener('pageshow', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    window.clearTimeout(timer)
    window.removeEventListener('focus', refresh)
    window.removeEventListener('pageshow', refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}

export const useToday = (): Day | undefined => {
  const today = useSyncExternalStore(
    subscribe,
    () =>
      `${new Intl.DateTimeFormat('en-CA').format()} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
    () => '',
  )
  return useMemo(() => {
    const [date, timeZone] = today.split(' ')
    return date && timeZone ? { date, timeZone } : undefined
  }, [today])
}
