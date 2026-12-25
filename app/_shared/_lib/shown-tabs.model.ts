type NearDay = { weekday: string; number: number }

export type ShownTabs = {
  title: string
  date: string
  detail: string
  open: boolean
  calendar: string
  previous: NearDay & { href: string }
  next: NearDay & { href: string | undefined }
}
