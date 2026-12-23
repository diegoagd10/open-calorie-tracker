import 'server-only'
import { cookies } from 'next/headers'
import type { Day } from './day.model'
import { STILL_TODAY_COOKIE, TODAY_COOKIE } from './today-cookie'

export const currentDay = async (): Promise<Day | undefined> => {
  const sent = await cookies()
  const [date = '', timeZone = ''] = sent.get(TODAY_COOKIE)?.value.split(' ') ?? []
  try {
    const onDevice = Temporal.PlainDate.from(date)
    const onServer = Temporal.Now.plainDateISO(timeZone)
    const known = sent.has(STILL_TODAY_COOKIE) || Temporal.PlainDate.compare(onDevice, onServer) > 0
    return { date: (known ? onDevice : onServer).toString(), timeZone }
  } catch {
    return undefined
  }
}
