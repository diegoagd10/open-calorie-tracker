type CalendarDay = {
  date: string
  number: number
  label: string
  href: string | undefined
  share: number
  over: boolean
  selected: boolean
}

export type CalendarMonth = {
  title: string
  daysBefore: number
  previous: string
  next: string | undefined
  today: string | undefined
  days: CalendarDay[]
}
