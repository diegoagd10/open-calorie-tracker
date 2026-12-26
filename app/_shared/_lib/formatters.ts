const LOCALE = 'en-US'

const NUMBERS = [0, 1, 2, 3].map(
  (maximumFractionDigits) => new Intl.NumberFormat(LOCALE, { maximumFractionDigits }),
)

const DATE_STYLES = {
  isoDate: { locale: 'en-CA' },
  clock: { locale: 'en-GB', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  time: { locale: LOCALE, timeStyle: 'short' },
  medium: { locale: LOCALE, dateStyle: 'medium' },
  full: { locale: LOCALE, dateStyle: 'full' },
  shortMonthDay: { locale: LOCALE, month: 'short', day: 'numeric' },
  monthDay: { locale: LOCALE, month: 'long', day: 'numeric' },
  monthDayYear: { locale: LOCALE, month: 'long', day: 'numeric', year: 'numeric' },
  monthYear: { locale: LOCALE, month: 'long', year: 'numeric' },
  weekday: { locale: LOCALE, weekday: 'long' },
  shortWeekday: { locale: LOCALE, weekday: 'short' },
} as const

const latest = new Map<string, { timeZone: string; formatter: Intl.DateTimeFormat }>()

export const formatNumber = (value: number, mostDecimals: 0 | 1 | 2 | 3 = 3): string =>
  NUMBERS[mostDecimals]!.format(value)

export const formatInstant = (
  instant: Date,
  timeZone: string,
  style: keyof typeof DATE_STYLES,
): string => {
  const kept = latest.get(style)
  if (kept?.timeZone === timeZone) return kept.formatter.format(instant)
  const { locale, ...options } = DATE_STYLES[style]
  const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone })
  latest.set(style, { timeZone, formatter })
  return formatter.format(instant)
}

export const formatDay = (date: string, style: keyof typeof DATE_STYLES): string =>
  formatInstant(new Date(date), 'UTC', style)

export const deviceTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone
