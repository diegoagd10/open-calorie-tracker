const LOCALE = 'en-US'

export const formatAmount = (amount: number): string =>
  `${new Intl.NumberFormat(LOCALE).format(amount)} fl oz`

export const formatTime = (instant: string, timeZone: string): string =>
  new Intl.DateTimeFormat(LOCALE, { timeStyle: 'short', timeZone })
    .format(new Date(instant))
    .replaceAll('\u202f', ' ')

export const formatDate = (date: string): string =>
  new Intl.DateTimeFormat(LOCALE, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(date))
