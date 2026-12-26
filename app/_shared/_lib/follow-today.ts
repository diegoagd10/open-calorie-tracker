import type { Day } from './day.model'
import { deviceTimeZone, formatInstant } from './formatters'
import { STILL_TODAY_COOKIE, TODAY_COOKIE } from './today-cookie'

export const dateIn = (instant: Date, timeZone: string): string =>
  formatInstant(instant, timeZone, 'isoDate')

const untilMidnight = (): number => {
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return midnight.getTime() - now.getTime()
}

const today = (): Day => {
  const timeZone = deviceTimeZone()
  return { date: dateIn(new Date(), timeZone), timeZone }
}

export const rememberToday = (): void => {
  const { date, timeZone } = today()
  const value = encodeURIComponent(`${date} ${timeZone}`)
  document.cookie = `${TODAY_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`
  const secondsLeft = Math.ceil(untilMidnight() / 1000)
  document.cookie = `${STILL_TODAY_COOKIE}=1; path=/; max-age=${secondsLeft}; samesite=lax`
}

export const followToday = (
  refresh: () => void,
  shownDate?: string,
  shownTimeZone?: string,
): (() => void) => {
  const check = (): void => {
    const { date, timeZone } = today()
    rememberToday()
    if (shownDate !== date || shownTimeZone !== timeZone) refresh()
  }
  let timer: number | undefined
  const waitForMidnight = (): void => {
    timer = window.setTimeout(() => {
      check()
      waitForMidnight()
    }, untilMidnight())
  }
  const listening = new AbortController()
  const { signal } = listening
  check()
  waitForMidnight()
  window.addEventListener('focus', check, { signal })
  window.addEventListener('pageshow', check, { signal })
  document.addEventListener('visibilitychange', check, { signal })
  return () => {
    window.clearTimeout(timer)
    listening.abort()
  }
}
