import type { LoggedAt } from '../../_shared/_lib/logged-at.model'
import type { DayRange } from './day-range.model'

const LONGEST_DAY_MS = 25 * 60 * 60 * 1000

export const isInDay = (time: Date, { start, end }: DayRange): time is LoggedAt =>
  time >= start && time < end

export const hasBegun = (time: Date): time is LoggedAt =>
  time.getTime() <= Date.now() + LONGEST_DAY_MS

export const toLoggedAt = (time: Date): LoggedAt => {
  if (!hasBegun(time))
    throw new Error('A meal or drink cannot be saved on a day that has not begun')
  return time
}
