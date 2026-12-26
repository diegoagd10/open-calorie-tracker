import type { LoggedAt } from '../../_shared/_lib/logged-at.model'
import type { Tap } from './api/models'
import { dayRange } from './day-range'
import { isInDay } from './logged-at'

export const tapTime = ({ at, date, timeZone }: Tap): LoggedAt | undefined => {
  try {
    const now = Temporal.Instant.fromEpochMilliseconds(Date.now()).toZonedDateTimeISO(timeZone)
    const tomorrow = now.toPlainDate().add({ days: 1 })
    if (Temporal.PlainDate.compare(date, tomorrow) > 0) return undefined
    const day = dayRange({ date, timeZone })
    const time = Math.max(new Date(at).getTime(), day.start.getTime())
    const loggedAt = new Date(Math.min(time, day.end.getTime() - 1))
    return isInDay(loggedAt, day) ? loggedAt : undefined
  } catch {
    return undefined
  }
}
