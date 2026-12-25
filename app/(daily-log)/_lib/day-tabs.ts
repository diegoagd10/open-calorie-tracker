import type { ShownTabs } from '../../_shared/_lib/shown-tabs.model'
import { calendarPath } from './month'
import { pathOnDay } from './shown-day'

const LOCALE = 'en-US'

export const dayTabs = (date: string, today: string, open: boolean): ShownTabs => {
  const day = Temporal.PlainDate.from(date)
  const before = day.subtract({ days: 1 })
  const after = day.add({ days: 1 })
  const isToday = date === today
  return {
    title: isToday ? 'Today' : day.toLocaleString(LOCALE, { weekday: 'long' }),
    date,
    detail: day.toLocaleString(LOCALE, {
      month: 'long',
      day: 'numeric',
      ...(day.year !== Temporal.PlainDate.from(today).year && { year: 'numeric' }),
    }),
    open,
    calendar: open
      ? pathOnDay('/', date, today)
      : calendarPath(date, today, day.toPlainYearMonth().toString()),
    previous: {
      weekday: before.toLocaleString(LOCALE, { weekday: 'short' }),
      number: before.day,
      href: pathOnDay('/', before.toString(), today),
    },
    next: {
      weekday: after.toLocaleString(LOCALE, { weekday: 'short' }),
      number: after.day,
      href: isToday ? undefined : pathOnDay('/', after.toString(), today),
    },
  }
}
