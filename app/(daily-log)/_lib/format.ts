import { formatDay, formatInstant } from '../../_shared/_lib/formatters'

export const formatTime = (instant: string, timeZone: string): string =>
  formatInstant(new Date(instant), timeZone, 'time').replaceAll('\u202f', ' ')

export const formatTimeOn = (instant: string, timeZone: string): string =>
  `${formatInstant(new Date(instant), timeZone, 'shortMonthDay')}, ${formatTime(instant, timeZone)}`

export const formatDate = (date: string): string => formatDay(date, 'full')
