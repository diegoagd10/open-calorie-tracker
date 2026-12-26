import { formatDay } from '../../_shared/_lib/formatters'
import type { ShownTabs } from '../../_shared/_lib/shown-tabs.model'
import { calendarPath } from './month'
import { pathOnDay } from './shown-day'

export const dayTabs = (date: string, today: string, open: boolean): ShownTabs => {
  const day = Temporal.PlainDate.from(date)
  const before = day.subtract({ days: 1 })
  const after = day.add({ days: 1 })
  const isToday = date === today
  return {
    title: isToday ? 'Today' : formatDay(date, 'weekday'),
    date,
    detail: formatDay(
      date,
      day.year === Temporal.PlainDate.from(today).year ? 'monthDay' : 'monthDayYear',
    ),
    open,
    calendar: open
      ? pathOnDay('/', date, today)
      : calendarPath(date, today, day.toPlainYearMonth().toString()),
    previous: {
      weekday: formatDay(before.toString(), 'shortWeekday'),
      number: before.day,
      href: pathOnDay('/', before.toString(), today),
    },
    next: {
      weekday: formatDay(after.toString(), 'shortWeekday'),
      number: after.day,
      href: isToday ? undefined : pathOnDay('/', after.toString(), today),
    },
  }
}
