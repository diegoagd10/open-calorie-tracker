import type { Tap } from './api/models'
import { dayRange } from './day-range'

export const tapTime = ({ at, date, timeZone }: Tap): Date | undefined => {
  try {
    const now = Temporal.Instant.fromEpochMilliseconds(Date.now()).toZonedDateTimeISO(timeZone)
    const tomorrow = now.toPlainDate().add({ days: 1 })
    if (Temporal.PlainDate.compare(date, tomorrow) > 0) return undefined
    const { start, end } = dayRange({ date, timeZone })
    const time = Math.max(new Date(at).getTime(), start.getTime())
    return new Date(Math.min(time, end.getTime() - 1))
  } catch {
    return undefined
  }
}
