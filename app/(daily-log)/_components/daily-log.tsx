'use client'

import { Note } from '../../_shared/_components/note'
import { formatDate } from '../_lib/format'
import { useToday } from '../_lib/use-today'
import { WaterLog } from './water-log'

export function DailyLog() {
  const today = useToday()
  if (!today) return <Note>Loading…</Note>
  return (
    <>
      <Note>{formatDate(today.date)}</Note>
      <WaterLog key={`${today.date} ${today.timeZone}`} day={today} />
    </>
  )
}
