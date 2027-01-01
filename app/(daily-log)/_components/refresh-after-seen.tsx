'use client'

import { useRouter } from 'next/navigation'
import { useLayoutEffect } from 'react'

export function RefreshAfterSeen() {
  const router = useRouter()

  useLayoutEffect(() => {
    router.refresh()
  }, [router])

  return <></>
}
