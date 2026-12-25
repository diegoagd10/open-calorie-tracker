'use client'

import { useRouter } from 'next/navigation'
import { useLayoutEffect } from 'react'
import { followToday } from '../_lib/follow-today'
import { Note } from './note'

type FollowTodayProps = { date: string; timeZone: string }

export function FollowToday({ date, timeZone }: FollowTodayProps) {
  const router = useRouter()

  useLayoutEffect(
    () => followToday(() => router.refresh(), date, timeZone),
    [date, timeZone, router],
  )

  return <></>
}

type TodayProps = { date?: string | undefined; timeZone?: string | undefined; children: string }

export function Today({ date, timeZone, children }: TodayProps) {
  const router = useRouter()

  useLayoutEffect(
    () => followToday(() => router.refresh(), date, timeZone),
    [date, timeZone, router],
  )

  return <Note date={date}>{children}</Note>
}
