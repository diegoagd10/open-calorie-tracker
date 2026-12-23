import type { Day, DayRange } from './day.model'

export const dayRange = ({ date, timeZone }: Day): DayRange | undefined => {
  try {
    const day = Temporal.PlainDate.from(date)
    const [start, end] = [day, day.add({ days: 1 })].map(
      (midnight) => new Date(midnight.toZonedDateTime(timeZone).epochMilliseconds),
    )
    return start && end && { start, end }
  } catch {
    return undefined
  }
}
