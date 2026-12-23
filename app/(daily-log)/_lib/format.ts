const LOCALE = 'en-US'

export const formatAmount = (amount: number): string =>
  `${new Intl.NumberFormat(LOCALE).format(amount)} fl oz`

export const formatTime = (instant: string): string =>
  new Intl.DateTimeFormat(LOCALE, { timeStyle: 'short' }).format(new Date(instant))

export const formatDate = (date: string): string =>
  new Intl.DateTimeFormat(LOCALE, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(date))
