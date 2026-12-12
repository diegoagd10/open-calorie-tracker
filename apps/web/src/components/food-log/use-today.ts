import { useSyncExternalStore } from 'react'

export type Today = { date: string; timeZone: string }

const pad = (value: number) => String(value).padStart(2, '0')

export const localDate = (now: Date) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

const snapshot = () =>
  `${localDate(new Date())} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`

const subscribe = (notify: () => void) => {
  let timer: number
  const schedule = () => {
    window.clearTimeout(timer)
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    timer = window.setTimeout(refresh, midnight.getTime() - now.getTime())
  }
  function refresh() {
    notify()
    schedule()
  }
  schedule()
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

export const useToday = (): Today | null => {
  const value = useSyncExternalStore(subscribe, snapshot, () => null)
  if (value === null) return null
  const [date = '', timeZone = ''] = value.split(' ')
  return { date, timeZone }
}
