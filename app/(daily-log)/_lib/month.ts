import { z } from 'zod'
import { calorieGoalsUntil } from '../../_shared/_lib/goals'
import type { Day } from '../../_shared/_lib/day.model'
import { formatDay } from '../../_shared/_lib/formatters'
import { dayRange } from './day-range'
import { findMeals } from './meals'
import type { CalendarMonth } from '../../_shared/_lib/calendar-month.model'
import { formatTotal, progressOf } from './nutrition'
import { pathOnDay } from './shown-day'

export const calendarPath = (date: string, today: string, month: string): string => {
  const path = pathOnDay('/', date, today)
  return `${path}${path === '/' ? '?' : '&'}month=${month}`
}

export const findMonth = async (
  userId: string,
  asked: string,
  shown: string,
  { date: today, timeZone }: Day,
): Promise<CalendarMonth> => {
  const thisMonth = Temporal.PlainDate.from(today).toPlainYearMonth()
  const wanted = z.iso.date().safeParse(`${asked}-01`).data?.slice(0, 7)
  const month =
    wanted && wanted <= thisMonth.toString()
      ? Temporal.PlainYearMonth.from(wanted)
      : Temporal.PlainDate.from(shown).toPlainYearMonth()
  const first = month.toPlainDate({ day: 1 })
  const last = month.toPlainDate({ day: month.daysInMonth })
  const meals = await findMeals(userId, {
    start: dayRange({ date: first.toString(), timeZone }).start,
    end: dayRange({ date: last.toString(), timeZone }).end,
  })
  const mealsByDate = Map.groupBy(meals, ({ loggedAt }) =>
    Temporal.Instant.from(loggedAt).toZonedDateTimeISO(timeZone).toPlainDate().toString(),
  )
  const goals = await calorieGoalsUntil(userId, last.toString())
  const pathTo = (months: number): string =>
    calendarPath(shown, today, month.add({ months }).toString())
  return {
    title: formatDay(first.toString(), 'monthYear'),
    daysBefore: first.dayOfWeek - 1,
    previous: pathTo(-1),
    next: month.equals(thisMonth) ? undefined : pathTo(1),
    today: shown === today && month.equals(thisMonth) ? undefined : pathOnDay('/', today, today),
    days: Array.from(Array(month.daysInMonth).keys(), (index) => {
      const day = first.add({ days: index })
      const date = day.toString()
      const eaten = (mealsByDate.get(date) ?? []).flatMap(({ ingredients }) => ingredients)
      const goal = goals.findLast(({ startDate }) => startDate <= date)
      const progress = progressOf(eaten, 'calories', goal ? [goal] : [])
      return {
        date,
        number: day.day,
        label: `${formatDay(date, 'monthDay')}, ${formatTotal(eaten, 'calories')} kcal`,
        href: date > today ? undefined : pathOnDay('/', date, today),
        share: progress?.share ?? (eaten.length ? 1 : 0),
        over: progress?.over ?? false,
        selected: date === shown,
      }
    }),
  }
}
