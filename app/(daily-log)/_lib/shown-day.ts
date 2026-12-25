import { z } from 'zod'
import type { Day } from '../../_shared/_lib/day.model'

export const shownDay = (asked: string, today: Day): Day => {
  const { data: date } = z.iso.date().safeParse(asked)
  if (!date || date > today.date) return today
  return { date, timeZone: today.timeZone }
}

export const pathOnDay = (path: '/' | '/water', date: string, today: string): string =>
  date === today ? path : `${path}?day=${date}`
