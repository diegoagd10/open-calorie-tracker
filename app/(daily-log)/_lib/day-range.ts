import type { Day } from '../../_shared/_lib/day.model'
import type { DayRange } from './day-range.model'

export const dayRange = ({ date, timeZone }: Day): DayRange => {
  const day = Temporal.PlainDate.from(date)
  const midnight = (start: Temporal.PlainDate): Date =>
    new Date(start.toZonedDateTime(timeZone).epochMilliseconds)
  return { start: midnight(day), end: midnight(day.add({ days: 1 })) }
}
