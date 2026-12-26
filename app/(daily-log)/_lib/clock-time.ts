import { formatInstant } from '../../_shared/_lib/formatters'

const MINUTE_MS = 60 * 1000
const DAY = 24 * 60

const minutes = (time: string): number => {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return hour * 60 + minute
}

export const clockTime = (instant: string | number, timeZone: string): string =>
  formatInstant(new Date(instant), timeZone, 'clock')

export const atClockTime = (instant: string, timeZone: string, time: string): string => {
  const start = new Date(instant).getTime()
  const moved = start + (minutes(time) - minutes(clockTime(start, timeZone))) * MINUTE_MS
  const clocksChanged = minutes(time) - minutes(clockTime(moved, timeZone))
  const shift = ((((clocksChanged + DAY / 2) % DAY) + DAY) % DAY) - DAY / 2
  return new Date(moved + shift * MINUTE_MS).toISOString()
}

export const isStillToCome = (instant: string): boolean =>
  Math.floor(new Date(instant).getTime() / MINUTE_MS) > Math.floor(Date.now() / MINUTE_MS)
