import 'server-only'
import { cookies } from 'next/headers'
import type { Day } from './day.model'
import { TODAY_COOKIE } from './today-cookie'

export const currentDay = async (): Promise<Day | undefined> => {
  const [date = '', timeZone = ''] = (await cookies()).get(TODAY_COOKIE)?.value.split(' ') ?? []
  try {
    const onDevice = Temporal.PlainDate.from(date)
    const onServer = Temporal.Now.plainDateISO(timeZone)
    const latest = Temporal.PlainDate.compare(onDevice, onServer) > 0 ? onDevice : onServer
    return { date: latest.toString(), timeZone }
  } catch {
    return undefined
  }
}
